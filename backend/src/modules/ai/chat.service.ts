import { Op } from "sequelize";
import { ChatMessage, ChatSession, Note } from "../../db/models";
import { httpError } from "../../utils/http-error";
import type { ChatMessageDto, ChatSessionDto, ExpandMode } from "./ai.schema";
import { askNotes, expandWithGeneralKnowledge } from "./ai.service";

const DEFAULT_CHAT_TITLE = "New chat";
const NOTE_INCLUDE = { model: Note, as: "note", attributes: ["id", "title"], required: false };

type SessionWithNote = ChatSession & { note?: { id: string; title: string } | null };

function toSessionDto(session: SessionWithNote): ChatSessionDto {
  return {
    id: session.id,
    title: session.title,
    noteId: session.noteId,
    noteTitle: session.note?.title ?? null,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString()
  };
}

function toMessageDto(message: ChatMessage): ChatMessageDto {
  return {
    id: message.id,
    sessionId: message.sessionId,
    role: message.role,
    content: message.content,
    citations: Array.isArray(message.citations) ? message.citations : [],
    status: message.status ?? null,
    missing: message.missing ?? null,
    sourceType: message.sourceType ?? "notes",
    createdAt: message.createdAt.toISOString()
  };
}

function deriveTitle(query: string): string {
  const clean = query.replace(/\s+/g, " ").trim();
  if (!clean) {
    return DEFAULT_CHAT_TITLE;
  }
  return clean.length > 80 ? `${clean.slice(0, 77)}...` : clean;
}

export async function listChatSessions(userId: string): Promise<ChatSessionDto[]> {
  const sessions = (await ChatSession.findAll({
    where: { userId },
    include: [NOTE_INCLUDE],
    order: [["updatedAt", "DESC"]]
  })) as SessionWithNote[];
  return sessions.map(toSessionDto);
}

export async function createChatSession(
  userId: string,
  title?: string,
  noteId?: string | null
): Promise<ChatSessionDto> {
  const cleanedTitle = title?.trim() || DEFAULT_CHAT_TITLE;
  const session = await ChatSession.create({
    userId,
    title: cleanedTitle,
    noteId: noteId ?? null
  });
  const note = session.noteId
    ? await Note.findOne({ where: { id: session.noteId, userId }, attributes: ["id", "title"] })
    : null;
  const withNote = session as SessionWithNote;
  withNote.note = note ? { id: note.id, title: note.title } : null;
  return toSessionDto(withNote);
}

export async function getChatSession(
  userId: string,
  sessionId: string
): Promise<{ chat: ChatSessionDto; messages: ChatMessageDto[] }> {
  const session = (await ChatSession.findOne({
    where: { id: sessionId, userId },
    include: [NOTE_INCLUDE]
  })) as SessionWithNote | null;
  if (!session) {
    throw httpError("Chat session not found", 404);
  }

  const messages = await ChatMessage.findAll({
    where: { sessionId: session.id },
    order: [["createdAt", "ASC"]]
  });

  return {
    chat: toSessionDto(session),
    messages: messages.map(toMessageDto)
  };
}

export async function renameChatSession(
  userId: string,
  sessionId: string,
  title: string
): Promise<ChatSessionDto> {
  const session = (await ChatSession.findOne({
    where: { id: sessionId, userId },
    include: [NOTE_INCLUDE]
  })) as SessionWithNote | null;
  if (!session) {
    throw httpError("Chat session not found", 404);
  }

  const cleaned = title.trim();
  if (!cleaned) {
    throw httpError("Chat title cannot be empty", 400);
  }

  await session.update({ title: cleaned });
  return toSessionDto(session);
}

export async function deleteChatSession(userId: string, sessionId: string): Promise<void> {
  const deleted = await ChatSession.destroy({
    where: { id: sessionId, userId }
  });
  if (deleted === 0) {
    throw httpError("Chat session not found", 404);
  }
}

export async function sendChatMessage(
  userId: string,
  sessionId: string,
  query: string,
  noteId?: string
): Promise<{
  chat: ChatSessionDto;
  userMessage: ChatMessageDto;
  assistantMessage: ChatMessageDto;
}> {
  const session = (await ChatSession.findOne({
    where: { id: sessionId, userId },
    include: [NOTE_INCLUDE]
  })) as SessionWithNote | null;
  if (!session) {
    throw httpError("Chat session not found", 404);
  }

  const trimmedQuery = query.trim();

  // Load recent prior turns before saving the new message so follow-ups have context.
  // Exclude general-knowledge expansions so they never contaminate notes-grounded answers.
  const priorMessages = await ChatMessage.findAll({
    where: { sessionId: session.id, sourceType: "notes" },
    order: [["createdAt", "DESC"]],
    limit: 6,
    attributes: ["role", "content"]
  });
  const history = priorMessages
    .reverse()
    .map((msg) => ({ role: msg.role, content: msg.content }));

  const userMessage = await ChatMessage.create({
    sessionId: session.id,
    role: "user",
    content: trimmedQuery,
    citations: [],
    status: null,
    missing: null,
    sourceType: "notes"
  });

  const effectiveNoteId = noteId ?? session.noteId ?? undefined;
  const aiResult = await askNotes(userId, trimmedQuery, effectiveNoteId, history);

  const assistantMessage = await ChatMessage.create({
    sessionId: session.id,
    role: "assistant",
    content: aiResult.answer,
    citations: aiResult.citations,
    status: aiResult.status,
    missing: aiResult.missing,
    sourceType: "notes"
  });

  const nextTitle =
    session.title === DEFAULT_CHAT_TITLE ? deriveTitle(trimmedQuery) : session.title;
  session.set("title", nextTitle);
  session.changed("updatedAt", true);
  await session.save();

  return {
    chat: toSessionDto(session),
    userMessage: toMessageDto(userMessage),
    assistantMessage: toMessageDto(assistantMessage)
  };
}

export async function expandChatMessage(
  userId: string,
  sessionId: string,
  messageId: string,
  mode: ExpandMode
): Promise<{
  chat: ChatSessionDto;
  assistantMessage: ChatMessageDto;
}> {
  const session = (await ChatSession.findOne({
    where: { id: sessionId, userId },
    include: [NOTE_INCLUDE]
  })) as SessionWithNote | null;
  if (!session) {
    throw httpError("Chat session not found", 404);
  }

  const target = await ChatMessage.findOne({
    where: { id: messageId, sessionId: session.id, role: "assistant" }
  });
  if (!target) {
    throw httpError("Assistant message not found", 404);
  }

  const priorUserMessage = await ChatMessage.findOne({
    where: {
      sessionId: session.id,
      role: "user",
      createdAt: { [Op.lte]: target.createdAt }
    },
    order: [["createdAt", "DESC"]]
  });

  const question = priorUserMessage?.content ?? session.title;
  const expandedContent = await expandWithGeneralKnowledge(question, target.content, mode);

  const assistantMessage = await ChatMessage.create({
    sessionId: session.id,
    role: "assistant",
    content: expandedContent,
    citations: [],
    status: null,
    missing: null,
    sourceType: "general"
  });

  session.changed("updatedAt", true);
  await session.save();

  return {
    chat: toSessionDto(session),
    assistantMessage: toMessageDto(assistantMessage)
  };
}
