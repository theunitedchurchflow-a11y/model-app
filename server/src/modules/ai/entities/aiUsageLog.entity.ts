import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";
import type { AiKeySource } from "../domain/aiErrors";

/** One row per attempt, and only counts: what was asked and answered is never stored. */
@Entity("ai_usage_logs")
@Index("IDX_ai_usage_logs_created", ["createdAt"])
@Index("IDX_ai_usage_logs_user_created", ["userId", "createdAt"])
@Index("IDX_ai_usage_logs_credential_created", ["credentialId", "createdAt"])
export class AiUsageLog {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "uuid" })
  userId: string;

  @Column({ name: "key_source", type: "varchar", length: 10 })
  keySource: AiKeySource;

  @Column({ name: "credential_id", type: "uuid" })
  credentialId: string;

  @Column({ type: "varchar", length: 20 })
  provider: string;

  @Column({ type: "varchar", length: 200 })
  model: string;

  @Column({ type: "varchar", length: 50 })
  feature: string;

  @Column({ name: "input_tokens", type: "integer", default: 0 })
  inputTokens: number;

  @Column({ name: "output_tokens", type: "integer", default: 0 })
  outputTokens: number;

  @Column({ type: "varchar", length: 10 })
  status: "ok" | "error";

  @Column({ name: "error_kind", type: "varchar", length: 30, nullable: true })
  errorKind: string | null;

  /** A failed try that a backup model then took over. Reports leave it out, so one request counts once. */
  @Column({ type: "boolean", default: false })
  superseded: boolean;

  @Column({ name: "duration_ms", type: "integer", default: 0 })
  durationMs: number;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
