import { FastifyReply, FastifyRequest } from "fastify";
import { ApiKeyParams, CreateApiKeyBody, LoginBody, RegisterBody } from "./auth.schema";
import {
  createApiKey as createUserApiKey,
  listApiKeys as listUserApiKeys,
  login as loginUser,
  register as registerUser,
  revokeApiKey as revokeUserApiKey
} from "./auth.service";

export async function register(request: FastifyRequest, reply: FastifyReply) {
  const body = request.body as RegisterBody;
  const user = await registerUser(body.email, body.password);

  return reply.status(201).send({ user });
}

export async function login(request: FastifyRequest, reply: FastifyReply) {
  const body = request.body as LoginBody;
  const result = await loginUser(request.server, body.email, body.password);

  return reply.code(200).send(result);
}

export async function createApiKey(request: FastifyRequest, reply: FastifyReply) {
  const body = request.body as CreateApiKeyBody;
  const result = await createUserApiKey(request.user.userId, body.name, body.expiresInDays ?? null);

  return reply.code(201).send(result);
}

export async function listApiKeys(request: FastifyRequest, reply: FastifyReply) {
  const apiKeys = await listUserApiKeys(request.user.userId);

  return reply.code(200).send({ apiKeys });
}

export async function revokeApiKey(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as ApiKeyParams;
  await revokeUserApiKey(request.user.userId, id);

  return reply.code(200).send({ success: true });
}
