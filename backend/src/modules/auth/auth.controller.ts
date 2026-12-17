import { FastifyReply, FastifyRequest } from "fastify";
import { LoginBody, RegisterBody } from "./auth.schema";
import { login as loginUser, register as registerUser } from "./auth.service";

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
