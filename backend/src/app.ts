import websocket from "@fastify/websocket";
import Fastify, { FastifyError } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import { env } from "./config/env";
import { aiRoutes } from "./modules/ai/ai.routes";
import { authRoutes } from "./modules/auth/auth.routes";
import { notesRoutes } from "./modules/notes/notes.routes";
import { storageRoutes } from "./modules/storage/storage.routes";
import { demoRoutes } from "./modules/demo/demo.routes";
import { registerOAuthRoutes } from "./modules/oauth/oauth.routes";
import { registerRealtimeRoutes } from "./modules/realtime/realtime.routes";
import { logger } from "./utils/logger";
import { registerRoutes } from "./utils/register-routes";

export async function buildApp() {
  const app = Fastify({
    logger: false,
    // Markdown notes are sent as JSON. 5 MB covers a 2 MB file plus JSON escaping overhead.
    bodyLimit: 5 * 1024 * 1024,
    // Render sits behind a proxy. Trust its X-Forwarded-For header so the demo rate limit sees real visitor IPs.
    trustProxy: true
  });

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    logger.error({ err: error }, error.message);
    const statusCode = error.statusCode ?? 500;

    if (error.validation) {
      return reply.code(400).send({
        message: "Invalid request",
        errors: error.validation
      });
    }

    return reply.status(statusCode).send({
      statusCode,
      message: statusCode >= 500 ? "Internal server error" : error.message
    });
  });

  await app.register(cors, {
    origin: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
  });
  await app.register(helmet);
  await app.register(jwt, {
    secret: env.JWT_SECRET
  });

  // OAuth 2.1 /oauth/token receives application/x-www-form-urlencoded from ChatGPT & Claude.
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => {
      try {
        done(null, Object.fromEntries(new URLSearchParams(body as string)));
      } catch (err) {
        done(err as Error);
      }
    }
  );
  
  app.get("/", async () => {
    return {
      message: "Save Notes AI is running",
      health: "/health"
    };
  });

  app.get("/health", async () => {
    return {
      status: "ok"
    };
  });

  registerRoutes(app, authRoutes);
  registerRoutes(app, notesRoutes);
  registerRoutes(app, aiRoutes);
  registerRoutes(app, storageRoutes);
  registerRoutes(app, demoRoutes);
  await registerOAuthRoutes(app);

  await app.register(websocket);
  await registerRealtimeRoutes(app);

  return app;
}
