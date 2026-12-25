import { AppDataSource } from "../../../infrastructure/database/dataSource";
import { logger } from "../../../infrastructure/logger/logger";

export class HealthService {
  static Instance = new HealthService();

  async check(): Promise<{ status: "ok" | "degraded"; database: { ok: boolean } }> {
    try {
      await AppDataSource.query("SELECT 1");
      return { status: "ok", database: { ok: true } };
    } catch (err) {
      logger.warn({ err }, "health check: database unreachable");
      return { status: "degraded", database: { ok: false } };
    }
  }
}
