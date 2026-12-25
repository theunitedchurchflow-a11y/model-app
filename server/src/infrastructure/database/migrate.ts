import { env } from "../../config/env";
import { connectDatabase } from "./connect";
import { AppDataSource } from "./dataSource";

/** Creates RelateDB's schema if needed, then applies (`up`) or reverts (`down`) its migrations. */
async function main(): Promise<void> {
  const { schema } = env.database;
  await connectDatabase();
  if (process.argv[2] === "down") {
    await AppDataSource.undoLastMigration();
    console.info(`Reverted the last migration in schema "${schema}"`);
  } else {
    await AppDataSource.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
    const applied = await AppDataSource.runMigrations();
    console.info(applied.length ? `Applied: ${applied.map((m) => m.name).join(", ")}` : `Schema "${schema}" is up to date`);
  }
  await AppDataSource.destroy();
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
