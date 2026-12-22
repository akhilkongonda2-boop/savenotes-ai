import { FastifyReply, FastifyRequest } from "fastify";
import {
  AskBody,
  ChatParams,
  CreateChatBody,
  ExpandChatBody,
  RenameChatBody,
  SearchNotesBody
} from "./ai.schema";
import { askNotes, searchNotes } from "./ai.service";
import {
  createChatSession,
  deleteChatSession,
  expandChatMessage,
  getChatSession,
  listChatSessions,
  renameChatSession,
  sendChatMessage
} from "./chat.service";

export async function ask(request: FastifyRequest, reply: FastifyReply) {
  const { query, noteId } = request.body as AskBody;
  const result = await askNotes(request.user.userId, query, noteId);

  return reply.send(result);
}

export async function search(request: FastifyRequest, reply: FastifyReply) {
  const { query, noteId, limit } = request.body as SearchNotesBody;
  const result = await searchNotes(request.user.userId, query, noteId, limit);

  return reply.send(result);
}

export async function listChats(request: FastifyRequest, reply: FastifyReply) {
  const chats = await listChatSessions(request.user.userId);
  return reply.send({ chats });
}

export async function createChat(request: FastifyRequest, reply: FastifyReply) {
  const body = (request.body as CreateChatBody | undefined) ?? {};
  const chat = await createChatSession(request.user.userId, body.title, body.noteId);
  return reply.code(201).send({ chat });
}

export async function getChat(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as ChatParams;
  const result = await getChatSession(request.user.userId, id);
  return reply.send(result);
}

export async function renameChat(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as ChatParams;
  const { title } = request.body as RenameChatBody;
  const chat = await renameChatSession(request.user.userId, id, title);
  return reply.send({ chat });
}

export async function removeChat(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as ChatParams;
  await deleteChatSession(request.user.userId, id);
  return reply.send({ success: true });
}

export async function postChatMessage(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as ChatParams;
  const { query, noteId } = request.body as AskBody;
  const result = await sendChatMessage(request.user.userId, id, query, noteId);
  return reply.send(result);
}

export async function postChatExpand(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as ChatParams;
  const { messageId, mode } = request.body as ExpandChatBody;
  const result = await expandChatMessage(request.user.userId, id, messageId, mode);
  return reply.send(result);
}
