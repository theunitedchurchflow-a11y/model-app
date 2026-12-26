import { AppDataSource } from "../../../infrastructure/database/dataSource";
import { BaseRepository } from "../../../shared/repositories/baseRepository";
import type { AiUsageReportDTO, KeyUsageDTO } from "../dto/ai.dto";
import { AiUsageLog } from "../entities/aiUsageLog.entity";

export type NewAiUsage = Omit<AiUsageLog, "id" | "createdAt">;

type Row = Record<string, string | number | Date | null>;
const LIMITS = "('account', 'rate_limit')";

export class AiUsageRepository extends BaseRepository<AiUsageLog> {
  static Instance = new AiUsageRepository();
  private constructor() {
    super(AiUsageLog);
  }

  async record(entry: NewAiUsage): Promise<void> {
    await this.repo().insert(entry);
  }

  /** Index: ai_usage_logs(credential_id, created_at). The caller passes only keys that the viewer may manage. */
  async byKeyAndModel(credentialIds: string[], since: Date): Promise<KeyUsageDTO[]> {
    const rows: Row[] = await AppDataSource.query(
      `SELECT credential_id, model, COUNT(*)::int AS requests, SUM(input_tokens + output_tokens)::bigint AS tokens,
              MAX(created_at) FILTER (WHERE error_kind IN ${LIMITS}) AS limit_at,
              MAX(created_at) FILTER (WHERE status = 'ok') AS ok_at
         FROM ${this.table} WHERE credential_id = ANY($1::uuid[]) AND created_at >= $2
        GROUP BY credential_id, model ORDER BY MAX(created_at) DESC`,
      [credentialIds, since],
    );
    return rows.map((r) => {
      const [limitAt, okAt] = [r.limit_at as Date | null, r.ok_at as Date | null];
      return {
        keyId: String(r.credential_id),
        model: String(r.model),
        requests: Number(r.requests),
        tokens: Number(r.tokens),
        // Over once it has answered again.
        limitedAt: limitAt && (!okAt || limitAt > okAt) ? limitAt : null,
      };
    });
  }

  /** Index: ai_usage_logs(created_at). Counts only what ran on the app's keys: personal keys are their owners' business. */
  async report(since: Date): Promise<AiUsageReportDTO> {
    const scope = `FROM ${this.table} WHERE key_source = 'app' AND NOT superseded AND created_at >= $1`;
    const measures = `COUNT(*)::int AS requests, COUNT(*) FILTER (WHERE status = 'error')::int AS failed, COUNT(DISTINCT user_id)::int AS people,
      COALESCE(SUM(input_tokens + output_tokens), 0)::bigint AS tokens,
      PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY duration_ms) FILTER (WHERE status = 'ok') AS typical_ms`;
    const [totals, features, errors]: [Row[], Row[], Row[]] = await Promise.all([
      AppDataSource.query(`SELECT ${measures} ${scope}`, [since]),
      AppDataSource.query(`SELECT feature, ${measures} ${scope} GROUP BY feature ORDER BY requests DESC`, [since]),
      AppDataSource.query(`SELECT COALESCE(error_kind, 'unknown') AS kind, COUNT(*)::int AS count ${scope} AND status = 'error' GROUP BY 1 ORDER BY 2 DESC`, [
        since,
      ]),
    ]);
    const read = (r: Row) => ({
      requests: Number(r.requests),
      failed: Number(r.failed),
      people: Number(r.people),
      tokens: Number(r.tokens),
      typicalMs: r.typical_ms === null ? null : Math.round(Number(r.typical_ms)),
    });
    return {
      totals: read(totals[0]),
      features: features.map((r) => ({ feature: String(r.feature), ...read(r) })),
      errors: errors.map((r) => ({ kind: String(r.kind), count: Number(r.count) })),
    };
  }
}
