import { FastifyReply, FastifyRequest } from "fastify";
import { AskBody } from "./ai.schema";
import { askNotes } from "./ai.service";

export async function ask(request: FastifyRequest, reply: FastifyReply) {
  const { query } = request.body as AskBody;
  const result = await askNotes(request.user.userId, query);

  return reply.send(result);
}
