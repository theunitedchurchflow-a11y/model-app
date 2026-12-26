import type { MigrationInterface, QueryRunner } from "typeorm";
import { schemaOf } from "./schemaOf";

/** Admins, saved provider keys and the usage log. */
export class AiKeysAndUsage1798156800000 implements MigrationInterface {
  name = "AiKeysAndUsage1798156800000";

  async up(queryRunner: QueryRunner): Promise<void> {
    const s = schemaOf(queryRunner);
    await queryRunner.query(`ALTER TABLE ${s}."users" ADD COLUMN "is_admin" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`
      CREATE TABLE ${s}."ai_credentials" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid,
        "provider" varchar(20) NOT NULL,
        "name" varchar(60),
        "model" varchar(200) NOT NULL,
        "chat_model" varchar(200),
        "feature_models" jsonb NOT NULL DEFAULT '{}',
        "favorite_models" jsonb NOT NULL DEFAULT '[]',
        "base_url" varchar(500),
        "key_ciphertext" text NOT NULL,
        "key_last4" varchar(4) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT false,
        "updated_by_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz,
        CONSTRAINT "PK_ai_credentials" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_ai_credentials_provider" CHECK ("provider" IN ('anthropic', 'openai', 'gemini', 'ollama')),
        CONSTRAINT "FK_ai_credentials_user" FOREIGN KEY ("user_id") REFERENCES ${s}."users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_ai_credentials_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES ${s}."users" ("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(`CREATE INDEX "IDX_ai_credentials_user" ON ${s}."ai_credentials" ("user_id")`);
    // One key in use per owner. COALESCE, because a unique index treats every NULL owner as different.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_ai_credentials_active" ON ${s}."ai_credentials" (COALESCE("user_id", '00000000-0000-0000-0000-000000000000'::uuid))
      WHERE "is_active" AND "deleted_at" IS NULL`);
    await queryRunner.query(`
      CREATE TABLE ${s}."ai_usage_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "key_source" varchar(10) NOT NULL,
        "credential_id" uuid NOT NULL,
        "provider" varchar(20) NOT NULL,
        "model" varchar(200) NOT NULL,
        "feature" varchar(50) NOT NULL,
        "input_tokens" integer NOT NULL DEFAULT 0,
        "output_tokens" integer NOT NULL DEFAULT 0,
        "status" varchar(10) NOT NULL,
        "error_kind" varchar(30),
        "superseded" boolean NOT NULL DEFAULT false,
        "duration_ms" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_usage_logs" PRIMARY KEY ("id"),
        CONSTRAINT "FK_ai_usage_logs_user" FOREIGN KEY ("user_id") REFERENCES ${s}."users" ("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(`CREATE INDEX "IDX_ai_usage_logs_created" ON ${s}."ai_usage_logs" ("created_at")`);
    await queryRunner.query(`CREATE INDEX "IDX_ai_usage_logs_user_created" ON ${s}."ai_usage_logs" ("user_id", "created_at")`);
    await queryRunner.query(`CREATE INDEX "IDX_ai_usage_logs_credential_created" ON ${s}."ai_usage_logs" ("credential_id", "created_at")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const s = schemaOf(queryRunner);
    await queryRunner.query(`DROP TABLE ${s}."ai_usage_logs"`);
    await queryRunner.query(`DROP TABLE ${s}."ai_credentials"`);
    await queryRunner.query(`ALTER TABLE ${s}."users" DROP COLUMN "is_admin"`);
  }
}
