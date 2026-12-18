import { Static, Type } from "@sinclair/typebox";

export const RegisterBodySchema = Type.Object({
  email: Type.String({ format: "email" }),
  password: Type.String({ minLength: 8 })
});

export const LoginBodySchema = Type.Object({
  email: Type.String({ format: "email" }),
  password: Type.String({ minLength: 1 })
});

const AuthUserSchema = Type.Object({
  id: Type.String(),
  email: Type.String({ format: "email" })
});

export const RegisterResponseSchema = Type.Object({
  user: AuthUserSchema
});

export const LoginResponseSchema = Type.Object({
  token: Type.String(),
  user: AuthUserSchema
});

export const ErrorResponseSchema = Type.Object({
  message: Type.String(),
  errors: Type.Optional(Type.Array(Type.Any()))
});

export const CreateApiKeyBodySchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 100 }),
  expiresInDays: Type.Optional(
    Type.Union([Type.Integer({ minimum: 1, maximum: 365 }), Type.Null()])
  )
});

export const ApiKeyParamsSchema = Type.Object({
  id: Type.String({ format: "uuid" })
});

const ApiKeySchema = Type.Object({
  id: Type.String(),
  name: Type.String(),
  createdAt: Type.String({ format: "date-time" }),
  expiresAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
  lastUsedAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
  revokedAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()])
});

export const CreateApiKeyResponseSchema = Type.Object({
  // Shown only once; the server stores just a hash of it.
  key: Type.String(),
  apiKey: ApiKeySchema
});

export const ListApiKeysResponseSchema = Type.Object({
  apiKeys: Type.Array(ApiKeySchema)
});

export const DeleteApiKeyResponseSchema = Type.Object({
  success: Type.Boolean()
});

export type RegisterBody = Static<typeof RegisterBodySchema>;
export type LoginBody = Static<typeof LoginBodySchema>;
export type CreateApiKeyBody = Static<typeof CreateApiKeyBodySchema>;
export type ApiKeyParams = Static<typeof ApiKeyParamsSchema>;
