import { FastifyInstance } from "fastify";
import bcrypt from "bcrypt";
import { User } from "../../db/models";
import { httpError } from "../../utils/http-error";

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
