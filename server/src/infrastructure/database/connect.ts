import { setTimeout as sleep } from "node:timers/promises";
import { logger } from "../logger/logger";
import { AppDataSource } from "./dataSource";

const TRANSIENT = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "57P03", "53300"]);
const DELAYS_MS = [500, 1000, 2000, 4000, 8000];

/** Retries only failures that pass on their own (DNS, a busy or restarting server). A wrong password fails at once. */
export async function connectDatabase(): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await AppDataSource.initialize();
      return;
    } catch (err) {
      const code = (err as { code?: string }).code ?? "";
      const delay = DELAYS_MS[attempt];
      if (!TRANSIENT.has(code) || delay === undefined) throw err;
      logger.warn({ code, retryInMs: delay }, "database not reachable yet");
      await sleep(delay);
    }
  }
}
