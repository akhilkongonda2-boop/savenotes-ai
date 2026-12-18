import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { runWithAuthHeader } from "./context/auth-context.js";
import { registerNotesTools } from "./tools/notes.tools.js";

// Cloud hosts (Render, etc.) inject PORT and need 0.0.0.0. Locally we stay on 127.0.0.1.
const HOST = process.env.MCP_HOST || (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
const PORT = Number(process.env.PORT || process.env.MCP_PORT || 3100);

const sessions = new Map<string, StreamableHTTPServerTransport>();

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function isInit(body: unknown): boolean {
  if (Array.isArray(body)) {
    return body.some((message) => isInitializeRequest(message));
  }
  return isInitializeRequest(body);
}

function createMcpServer() {
  const server = new McpServer({
    name: "savenotes-ai",
    version: "1.0.0"
  });
  registerNotesTools(server);
  return server;
}

async function handleMcp(req: IncomingMessage, res: ServerResponse) {
  const sessionId = header(req, "mcp-session-id");
  const method = req.method ?? "GET";

  if (method === "POST") {
    let body: unknown;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, {
        jsonrpc: "2.0",
        error: { code: -32700, message: "Parse error" },
        id: null
      });
      return;
    }

    const existing = sessionId ? sessions.get(sessionId) : undefined;
    if (existing) {
      await existing.handleRequest(req, res, body);
      return;
    }

    if (!sessionId && isInit(body)) {
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          sessions.set(id, transport);
        }
      });

      transport.onclose = () => {
        if (transport.sessionId) {
          sessions.delete(transport.sessionId);
        }
      };

      await createMcpServer().connect(transport);
      await transport.handleRequest(req, res, body);
      return;
    }

    if (sessionId) {
      sendJson(res, 404, {
        jsonrpc: "2.0",
        error: { code: -32001, message: "Session not found" },
        id: null
      });
      return;
    }

    sendJson(res, 400, {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Bad Request: No valid session ID provided" },
      id: null
    });
    return;
  }

  if (method === "GET" || method === "DELETE") {
    if (!sessionId || !sessions.has(sessionId)) {
      sendJson(res, sessionId ? 404 : 400, {
        jsonrpc: "2.0",
        error: {
          code: sessionId ? -32001 : -32000,
          message: sessionId ? "Session not found" : "Missing session ID"
        },
        id: null
      });
      return;
    }

    await sessions.get(sessionId)!.handleRequest(req, res);
    return;
  }

  res.writeHead(405, { allow: "GET, POST, DELETE" });
  res.end();
}

const httpServer = createServer(async (req, res) => {
  const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;

  // Health check for cloud hosts. Unauthenticated and returns no data.
  if (pathname === "/health" && req.method === "GET") {
    sendJson(res, 200, { status: "ok" });
    return;
  }

  if (pathname !== "/mcp") {
    sendJson(res, 404, { message: "Not found" });
    return;
  }

  try {
    await runWithAuthHeader(header(req, "authorization"), () => handleMcp(req, res));
  } catch (error) {
    console.error("MCP request failed:", error);
    if (!res.headersSent) {
      sendJson(res, 500, {
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null
      });
    }
  }
});

httpServer.listen(PORT, HOST, () => {
  console.log(`SaveNotes MCP streamable HTTP listening at http://${HOST}:${PORT}/mcp`);
});
