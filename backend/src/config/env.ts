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
    AI_MIN_SIMILARITY: Type.Number({ default: 0.7, minimum: 0, maximum: 1 }),

    // Groq key, used only for Ask AI chat completions. Optional, so the rest of
    // the app still starts without it; Ask AI returns 503 when it's missing.
    AI_CHAT_API_KEY: Type.Optional(Type.String({ minLength: 1 })),
    AI_CHAT_MODEL: Type.String({ minLength: 1, default: "openai/gpt-oss-120b" })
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
  // Treat an empty AI_CHAT_API_KEY= line as "not set" instead of a validation error.
  AI_CHAT_API_KEY: process.env.AI_CHAT_API_KEY || undefined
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
