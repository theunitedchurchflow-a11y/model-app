import { createApp } from "./app";
import { SHUTDOWN_TIMEOUT_MS } from "./config/constants";
import { env } from "./config/env";
import { connectDatabase } from "./infrastructure/database/connect";
import { AppDataSource } from "./infrastructure/database/dataSource";
import { logger } from "./infrastructure/logger/logger";

async function main(): Promise<void> {
  if (env.database.unverifiedTls) logger.warn("Database traffic is encrypted, but the server certificate is not verified. Set DATABASE_CA_CERT to verify it.");
  if (!env.ai.configured) logger.warn("AI is off: provider keys cannot be saved until AI_KEYS_SECRET is set.");
  await connectDatabase();
  const server = createApp().listen(env.port, () => logger.info(`RelateDB API on port ${env.port}, database schema "${env.database.schema}"`));

  const shutdown = () => {
    logger.info("shutting down");
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    server.close(() => void AppDataSource.destroy().finally(() => process.exit(0)));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  logger.fatal({ err }, "failed to start");
  process.exit(1);
});
