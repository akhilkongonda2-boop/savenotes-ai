import dotenv from "dotenv";
import { Static, Type } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";

dotenv.config();

const EnvSchema = Type.Object(
  {
    NODE_ENV: Type.Union(
      [Type.Literal("development"), Type.Literal("test"), Type.Literal("production")],
      { default: "development" }
    ),
    PORT: Type.Number({ default: 5000 }),
    DATABASE_URL: Type.String({ minLength: 1 }),
    JWT_SECRET: Type.String({ minLength: 16 }),

    // Gemini key, used for embeddings (embedding.client.ts).
    AI_API_KEY: Type.String({ minLength: 1 }),
    AI_ENDPOINT: Type.String({ minLength: 1, default: "https://generativelanguage.googleapis.com/v1beta/openai/" }),
    AI_EMBEDDING_MODEL: Type.String({ minLength: 1, default: "gemini-embedding-001" }),
    AI_MIN_SIMILARITY: Type.Number({ default: 0.55, minimum: 0, maximum: 1 }),

    // Groq key, used only for Ask AI chat completions. Optional, so the rest of
    // the app still starts without it; Ask AI returns 503 when it's missing.
    AI_CHAT_API_KEY: Type.Optional(Type.String({ minLength: 1 })),
    AI_CHAT_MODEL: Type.String({ minLength: 1, default: "openai/gpt-oss-120b" }),

    // Backblaze B2 (S3-compatible) storage for document uploads. Optional so the
    // server still starts without it; document endpoints return 503 if missing.
    B2_REGION: Type.Optional(Type.String({ minLength: 1 })),
    B2_ENDPOINT: Type.Optional(Type.String({ minLength: 1 })),
    B2_KEY_ID: Type.Optional(Type.String({ minLength: 1 })),
    B2_APPLICATION_KEY: Type.Optional(Type.String({ minLength: 1 })),
    B2_BUCKET_NAME: Type.Optional(Type.String({ minLength: 1 })),

    // Public URLs used in OAuth 2.1 metadata (for ChatGPT / Claude MCP connectors).
    PUBLIC_API_URL: Type.Optional(Type.String({ minLength: 1 })),
    FRONTEND_URL: Type.String({ minLength: 1, default: "http://localhost:4200" })
  },
  { additionalProperties: true }
);

const rawEnv = {
  ...process.env,
  PORT: process.env.PORT
    ? Number(process.env.PORT)
    : undefined,
  AI_MIN_SIMILARITY: process.env.AI_MIN_SIMILARITY
    ? Number(process.env.AI_MIN_SIMILARITY)
    : undefined,
  // Treat empty optional lines as "not set" instead of validation errors.
  AI_CHAT_API_KEY: process.env.AI_CHAT_API_KEY || undefined,
  B2_REGION: process.env.B2_REGION || undefined,
  B2_ENDPOINT: process.env.B2_ENDPOINT || undefined,
  B2_KEY_ID: process.env.B2_KEY_ID || undefined,
  B2_APPLICATION_KEY: process.env.B2_APPLICATION_KEY || undefined,
  B2_BUCKET_NAME: process.env.B2_BUCKET_NAME || undefined,
  PUBLIC_API_URL: process.env.PUBLIC_API_URL || undefined,
  FRONTEND_URL: process.env.FRONTEND_URL || undefined
};
const convertedEnv= Value.Default(EnvSchema, rawEnv);

if (!Value.Check(EnvSchema, convertedEnv)) {
  const errors = [...Value.Errors(EnvSchema, convertedEnv)].map((error) => {
    return `${error.path}: ${error.message}`;
  });

  console.error("Invalid environment variables:", errors);
  process.exit(1);
}

export const env: Static<typeof EnvSchema> = convertedEnv;
