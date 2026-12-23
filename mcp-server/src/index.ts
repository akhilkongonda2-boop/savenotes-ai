import { randomUUID } from "node:crypto";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { loadEnv } from "./config/env.js";
import { registerNotesTools } from "./tools/notes.tools.js";

const mcpEnv = loadEnv();

function getPublicMcpUrl(req: FastifyRequest): string {
  if (process.env.MCP_PUBLIC_URL) {
    return process.env.MCP_PUBLIC_URL.replace(/\/+$/, "");
  }
  const proto = getHeader(req, "x-forwarded-proto")?.split(",")[0]?.trim() || req.protocol;
  const host = getHeader(req, "x-forwarded-host")?.split(",")[0]?.trim() || getHeader(req, "host") || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function hasBearerOrFallbackKey(req: FastifyRequest): boolean {
  const auth = getHeader(req, "authorization");
  if (auth?.startsWith("Bearer ") && auth.slice("Bearer ".length).trim().length > 0) {
    return true;
  }
  return mcpEnv.apiKey.length > 0;
}

function sendUnauthorized(req: FastifyRequest, reply: FastifyReply) {
  const metadataUrl = `${getPublicMcpUrl(req)}/.well-known/oauth-protected-resource`;
  return reply
    .code(401)
    .header("WWW-Authenticate", `Bearer resource_metadata="${metadataUrl}"`)
    .send({ error: "unauthorized", error_description: "Bearer token required" });
}

// Cloud hosts (Render, etc.) inject PORT and need 0.0.0.0. Locally we stay on 127.0.0.1.
const HOST = process.env.MCP_HOST || (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
const PORT = Number(process.env.PORT || process.env.MCP_PORT || 3100);

const sessions = new Map<string, StreamableHTTPServerTransport>();

function getHeader(req: FastifyRequest, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

// Short label for each JSON-RPC message, e.g. "initialize", "tools/list", "tools/call:ask_notes".
function describeRequest(body: unknown): string {
  const messages = Array.isArray(body) ? body : [body];
  return messages
    .map((msg) => {
      if (!msg || typeof msg !== "object" || !("method" in msg)) {
        return "response";
      }
      const { method, params } = msg as { method: string; params?: { name?: string } };
      return method === "tools/call" && params?.name ? `tools/call:${params.name}` : method;
    })
    .join(", ");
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

const app = Fastify({ logger: false });

app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, _req, reply) => {
  if (error.statusCode === 400 && error.code === "FST_ERR_CTP_INVALID_JSON_BODY") {
    return reply.code(400).send({
      jsonrpc: "2.0",
      error: { code: -32700, message: "Parse error" },
      id: null
    });
  }

  console.error("MCP request failed:", error);
  if (!reply.sent) {
    return reply.code(error.statusCode ?? 500).send({
      jsonrpc: "2.0",
      error: { code: -32603, message: "Internal server error" },
      id: null
    });
  }
});

// Health check for cloud hosts. Unauthenticated and returns no data.
app.get("/health", async () => ({ status: "ok" }));

// RFC 9728 Protected Resource Metadata so ChatGPT / Claude can discover SaveNotes AI OAuth.
app.get("/.well-known/oauth-protected-resource", async (req) => ({
  resource: `${getPublicMcpUrl(req)}/mcp`,
  authorization_servers: [mcpEnv.apiBaseUrl],
  bearer_methods_supported: ["header"],
  scopes_supported: ["mcp:tools"]
}));

app.post("/mcp", async (req, reply) => {
  if (!hasBearerOrFallbackKey(req)) {
    return sendUnauthorized(req, reply);
  }
  const sessionId = getHeader(req, "mcp-session-id");
  const body = req.body;
  console.log(`[mcp] POST session=${sessionId ?? "none"} ${describeRequest(body)}`);

  const existing = sessionId ? sessions.get(sessionId) : undefined;
  if (existing) {
    reply.hijack();
    await existing.handleRequest(req.raw, reply.raw, body);
    return;
  }

  if (!sessionId && isInit(body)) {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (id) => {
        sessions.set(id, transport);
        console.log(`[mcp] new session=${id}`);
      }
    });

    transport.onclose = () => {
      if (transport.sessionId) {
        sessions.delete(transport.sessionId);
      }
    };

    await createMcpServer().connect(transport);
    reply.hijack();
    await transport.handleRequest(req.raw, reply.raw, body);
    return;
  }

  if (sessionId) {
    return reply.code(404).send({
      jsonrpc: "2.0",
      error: { code: -32001, message: "Session not found" },
      id: null
    });
  }

  return reply.code(400).send({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Bad Request: No valid session ID provided" },
    id: null
  });
});

async function handleSessionRequest(req: FastifyRequest, reply: FastifyReply) {
  const sessionId = getHeader(req, "mcp-session-id");
  console.log(`[mcp] ${req.method} session=${sessionId ?? "none"}`);
  const existing = sessionId ? sessions.get(sessionId) : undefined;

  if (!existing) {
    return reply.code(sessionId ? 404 : 400).send({
      jsonrpc: "2.0",
      error: {
        code: sessionId ? -32001 : -32000,
        message: sessionId ? "Session not found" : "Missing session ID"
      },
      id: null
    });
  }

  reply.hijack();
  await existing.handleRequest(req.raw, reply.raw);
}

app.get("/mcp", handleSessionRequest);
app.delete("/mcp", handleSessionRequest);

await app.listen({ port: PORT, host: HOST });
console.log(`SaveNotes MCP streamable HTTP listening at http://${HOST}:${PORT}/mcp`);
