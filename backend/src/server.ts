import { buildApp } from "./app";
import { env } from "./config/env";
import "./db/models";
import { connectDatabase } from "./db/sequelize";
import { startIndexingWorker } from "./modules/indexing/indexing-worker";
import { logger } from "./utils/logger";

async function startServer() {
  const app = await buildApp();

  await connectDatabase();

  await app.listen({
    port: env.PORT,
    host: "0.0.0.0"
  });

  startIndexingWorker();

  logger.info(`Server running successfully at http://localhost:${env.PORT}`);
}

startServer().catch((error) => {
  logger.error({ err: error }, "Server failed to start");
  process.exit(1);
});