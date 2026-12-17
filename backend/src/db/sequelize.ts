import { Sequelize } from "sequelize";
import { env } from "../config/env";
import { logger } from "../utils/logger";

export const sequelize = new Sequelize(env.DATABASE_URL, {
  dialect: "postgres",
  logging: false,
  dialectOptions: {
    ssl: {
      require: true,
      rejectUnauthorized: false
    }
  }
});

export async function connectDatabase() {
  await sequelize.authenticate();
  logger.info("Database connected successfully");
}