import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface McpEnv {
  apiBaseUrl: string;
  apiKey: string;
}

// Load mcp-server/.env if present. Variables already set in the environment win.
const envFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export function loadEnv(): McpEnv {
  const apiBaseUrl = (process.env.SAVENOTES_API_URL || "http://localhost:5000").replace(/\/+$/, "");
  const apiKey = process.env.SAVENOTES_API_KEY || "";

  return { apiBaseUrl, apiKey };
}
