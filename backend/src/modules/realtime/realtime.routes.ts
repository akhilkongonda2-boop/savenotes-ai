import { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import { addConnection, removeConnection } from "./ws-hub";

// Browsers cannot set an Authorization header on `new WebSocket(url)`, so the JWT goes in the query string.
interface WsQuery {
  token?: string;
}

// Close code for a rejected token. Codes 4000-4999 are reserved for applications.
const UNAUTHORIZED_CODE = 4401;

export async function registerRealtimeRoutes(app: FastifyInstance) {
  app.get<{ Querystring: WsQuery }>("/ws", { websocket: true }, (socket: WebSocket, request) => {
    let userId: string;

    try {
      const payload = app.jwt.verify<{ userId?: string }>(request.query.token ?? "");

      if (!payload.userId) {
        throw new Error("Token has no userId");
      }

      userId = payload.userId;
    } catch {
      socket.close(UNAUTHORIZED_CODE, "Unauthorized");
      return;
    }

    addConnection(userId, socket);
    socket.send(JSON.stringify({ type: "connected" }));

    socket.on("close", () => removeConnection(userId, socket));
    socket.on("error", () => removeConnection(userId, socket));
  });
}
