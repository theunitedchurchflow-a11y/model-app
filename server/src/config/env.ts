import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(__dirname, "../../.env"), quiet: true });

/** The database is shared with another application whose tables live in `public`; RelateDB must never use it. */
const schemaName = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,62}$/, "must be a lower-case identifier")
  .refine((v) => v !== "public" && !v.startsWith("pg_"), "must be RelateDB's own schema, not public or a system schema");

const bool = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  API_PREFIX: z.string().startsWith("/").default("/api/v1"),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),
  LOG_LEVEL: z.string().default("info"),
  DATABASE_URL: z.string().url(),
  DATABASE_SSL: bool,
  DATABASE_CA_CERT: z.preprocess(emptyToUndefined, z.string().optional()),
  DB_SCHEMA: z.preprocess(emptyToUndefined, schemaName.default("relatedb")),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(20).default(3),
  AI_KEYS_SECRET: z.preprocess(emptyToUndefined, z.string().min(32, "must be at least 32 characters").optional()),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(90_000),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment:");
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}
const e = parsed.data;

/** Accepts a pasted PEM, a `\n`-escaped PEM, or base64. */
function readCa(value?: string): string | undefined {
  if (!value) return undefined;
  const text = value.replace(/\\n/g, "\n");
  return text.includes("BEGIN CERTIFICATE") ? text : Buffer.from(value, "base64").toString("utf8");
}

/** `sslmode` is read here and removed, because pg would otherwise let it override the explicit TLS settings below. */
function readDatabase() {
  const url = new URL(e.DATABASE_URL);
  const mode = url.searchParams.get("sslmode");
  url.searchParams.delete("sslmode");
  const useTls = e.DATABASE_SSL || (mode !== null && mode !== "disable");
  const ca = readCa(e.DATABASE_CA_CERT);
  return {
    url: url.toString(),
    schema: e.DB_SCHEMA,
    poolMax: e.DB_POOL_MAX,
    ssl: useTls ? (ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false }) : (false as const),
    /** Encrypted, but the server's identity is not checked until DATABASE_CA_CERT is set. */
    unverifiedTls: useTls && !ca,
  };
}

export const env = {
  nodeEnv: e.NODE_ENV,
  isProduction: e.NODE_ENV === "production",
  port: e.PORT,
  apiPrefix: e.API_PREFIX,
  corsOrigins: e.CORS_ORIGINS.split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean),
  logLevel: e.LOG_LEVEL,
  database: readDatabase(),
  ai: {
    /** Encrypts the saved provider keys. Without it none can be saved, so AI is off. */
    keysSecret: e.AI_KEYS_SECRET ?? "",
    configured: e.AI_KEYS_SECRET !== undefined,
    requestTimeoutMs: e.AI_REQUEST_TIMEOUT_MS,
  },
};
