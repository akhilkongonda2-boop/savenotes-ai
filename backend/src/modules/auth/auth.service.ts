import { createHash, randomBytes } from "node:crypto";
import { FastifyInstance } from "fastify";
import bcrypt from "bcrypt";
import { ApiKey, User } from "../../db/models";
import { httpError } from "../../utils/http-error";
import { logger } from "../../utils/logger";

export const API_KEY_PREFIX = "sn_";

export async function register(email: string, password: string) {
  const existingUser = await User.findOne({ where: { email } });

  if (existingUser) {
    throw httpError("User already exists", 409);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ email, passwordHash });

  return {
    id: user.id,
    email: user.email
  };
}

export async function login(app: FastifyInstance, email: string, password: string) {
  const user = await User.unscoped().findOne({ where: { email } });

  const isPasswordValid = user ? await bcrypt.compare(password, user.passwordHash) : false;

  if (!user || !isPasswordValid) {
    throw httpError("Invalid email or password", 401);
  }

  const token = app.jwt.sign({ userId: user.id }, { expiresIn: "1h" });

  return {
    token,
    user: {
      id: user.id,
      email: user.email
    }
  };
}

function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

function toApiKeyDto(apiKey: ApiKey) {
  return {
    id: apiKey.id,
    name: apiKey.name,
    createdAt: apiKey.createdAt,
    expiresAt: apiKey.expiresAt,
    lastUsedAt: apiKey.lastUsedAt,
    revokedAt: apiKey.revokedAt
  };
}

/** Creates a key for the user. The raw key is returned once and never stored. */
export async function createApiKey(
  userId: string,
  name: string,
  expiresInDays: number | null = null
) {
  const key = `${API_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
  const expiresAt =
    expiresInDays !== null ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000) : null;
  const apiKey = await ApiKey.create({ userId, name, keyHash: hashApiKey(key), expiresAt });

  return { key, apiKey: toApiKeyDto(apiKey) };
}

export async function listApiKeys(userId: string) {
  const apiKeys = await ApiKey.findAll({
    where: { userId },
    order: [["createdAt", "DESC"]]
  });

  return apiKeys.map(toApiKeyDto);
}

export async function revokeApiKey(userId: string, id: string) {
  const apiKey = await ApiKey.findOne({ where: { id, userId } });

  if (!apiKey) {
    throw httpError("API key not found", 404);
  }

  if (!apiKey.revokedAt) {
    await apiKey.update({ revokedAt: new Date() });
  }
}

/** Returns the owning user's id for a valid, non-revoked key, or null otherwise. */
export async function resolveApiKeyUserId(key: string): Promise<string | null> {
  const apiKey = await ApiKey.findOne({
    where: { keyHash: hashApiKey(key), revokedAt: null }
  });

  if (!apiKey) {
    return null;
  }

  if (apiKey.expiresAt && apiKey.expiresAt.getTime() <= Date.now()) {
    return null;
  }
  return apiKey.userId;
}
