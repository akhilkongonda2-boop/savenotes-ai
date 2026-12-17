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

export type RegisterBody = Static<typeof RegisterBodySchema>;
export type LoginBody = Static<typeof LoginBodySchema>;
