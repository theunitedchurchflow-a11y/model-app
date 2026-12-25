import "reflect-metadata";
import { DataSource } from "typeorm";
import { env } from "../../config/env";
import { entities } from "./entities";
import { migrations } from "./migrations";

export const AppDataSource = new DataSource({
  type: "postgres",
  url: env.database.url,
  schema: env.database.schema,
  ssl: env.database.ssl,
  entities,
  migrations,
  migrationsTableName: "migrations",
  synchronize: false,
  // gen_random_uuid() is built in, and this shared database must not have extensions installed as a side effect.
  uuidExtension: "pgcrypto",
  installExtensions: false,
  extra: { max: env.database.poolMax, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 300_000, keepAlive: true },
});
