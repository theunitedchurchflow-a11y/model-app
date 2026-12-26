import pino from "pino";
import { env } from "../../config/env";

export const logger = pino({
  level: env.logLevel,
  base: { service: "relatedb-api" },
  redact: ["req.headers.authorization", "req.headers.cookie", "*.apiKey", "*.password", "*.pass", "*.token"],
});
