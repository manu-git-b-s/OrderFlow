import app from "./app";
import { config } from "./config";

import { connectDatabase, disconnectDatabase } from "./config/database";

import { createLogger } from "@orderflow/logger";

const logger = createLogger("auth-service");

const start = async () => {
  try {
    await connectDatabase();

    logger.info("PostgreSQL connected successfully");

    const server = app.listen(config.PORT, "127.0.0.1", () => {
      logger.info({ port: config.PORT }, "Auth Service started successfully");
    });

    const shutdown = () => {
      server.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.once("SIGTERM", shutdown);
    process.once("SIGINT", shutdown);
  } catch (error) {
    logger.error({ errorType: error instanceof Error ? error.name : "unknown" }, "Startup failed");
    process.exit(1);
  }
};

start();
