import { FastifyReply, FastifyRequest } from "fastify";
import { httpError } from "../../utils/http-error";
import { DemoAskBody } from "./demo.schema";
import { askDemo } from "./demo.service";
import { isDemoRateLimited } from "./demo-rate-limit";

export async function demoAsk(request: FastifyRequest, reply: FastifyReply) {
  if (isDemoRateLimited(request.ip)) {
    throw httpError("You have asked a lot of questions. Please wait a minute and try again.", 429);
  }

  const query = (request.body as DemoAskBody).query.trim();
  if (!query) {
    throw httpError("Please enter a question", 400);
  }

  const result = await askDemo(query);

  return reply.send(result);
}
