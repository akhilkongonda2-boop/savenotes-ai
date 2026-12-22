import { FastifyReply, FastifyRequest } from "fastify";
import {
  BulkDeleteNotesBody,
  CreateNoteBody,
  ListNotesQuery,
  NoteParams,
  UpdateNoteBody
} from "./notes.schema";
import {
  createNote,
  createStarterNotes,
  deleteNote,
  deleteNotesBulk,
  getNote,
  listNotes,
  updateNote
} from "./notes.service";

export async function create(request: FastifyRequest, reply: FastifyReply) {
  const note = await createNote(request.user.userId, request.body as CreateNoteBody);

  return reply.code(201).send({ note });
}

export async function list(request: FastifyRequest, reply: FastifyReply) {
  const { page = 1, limit = 20, q, contentType } = request.query as ListNotesQuery;
  const result = await listNotes(request.user.userId, page, limit, { q, contentType });

  return reply.send(result);
}

export async function getOne(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as NoteParams;
  const note = await getNote(request.user.userId, id);

  return reply.send({ note });
}

export async function update(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as NoteParams;
  const note = await updateNote(request.user.userId, id, request.body as UpdateNoteBody);

  return reply.send({ note });
}

export async function remove(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as NoteParams;
  await deleteNote(request.user.userId, id);

  return reply.send({ success: true });
}

export async function removeBulk(request: FastifyRequest, reply: FastifyReply) {
  const { ids } = request.body as BulkDeleteNotesBody;
  const deletedCount = await deleteNotesBulk(request.user.userId, ids);

  return reply.send({ success: true, deletedCount });
}

export async function loadStarter(request: FastifyRequest, reply: FastifyReply) {
  const result = await createStarterNotes(request.user.userId);

  return reply.code(201).send(result);
}
