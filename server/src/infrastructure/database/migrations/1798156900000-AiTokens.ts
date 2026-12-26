import type { MigrationInterface, QueryRunner } from "typeorm";
import { schemaOf } from "./schemaOf";

/** Token balances, their ledger, and the switch that turns metering on. */
export class AiTokens1798156900000 implements MigrationInterface {
  name = "AiTokens1798156900000";

  async up(queryRunner: QueryRunner): Promise<void> {
    const s = schemaOf(queryRunner);
    await queryRunner.query(`
      CREATE TABLE ${s}."ai_settings" (
        "id" smallint NOT NULL DEFAULT 1,
        "metered" boolean NOT NULL DEFAULT true,
        "updated_by_id" uuid,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_settings" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_ai_settings_single" CHECK ("id" = 1),
        CONSTRAINT "FK_ai_settings_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES ${s}."users" ("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(`
      CREATE TABLE ${s}."ai_credit_accounts" (
        "user_id" uuid NOT NULL,
        "balance" bigint NOT NULL DEFAULT 0,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_credit_accounts" PRIMARY KEY ("user_id"),
        CONSTRAINT "CHK_ai_credit_accounts_balance" CHECK ("balance" >= 0),
        CONSTRAINT "FK_ai_credit_accounts_user" FOREIGN KEY ("user_id") REFERENCES ${s}."users" ("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(`
      CREATE TABLE ${s}."ai_credit_transactions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "type" varchar(20) NOT NULL,
        "amount" bigint NOT NULL,
        "balance_after" bigint NOT NULL,
        "feature" varchar(50),
        "note" varchar(300),
        "actor_id" uuid,
        "hidden_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_credit_transactions" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_ai_credit_transactions_type" CHECK ("type" IN ('grant', 'adjustment', 'usage')),
        CONSTRAINT "FK_ai_credit_transactions_user" FOREIGN KEY ("user_id") REFERENCES ${s}."users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_ai_credit_transactions_actor" FOREIGN KEY ("actor_id") REFERENCES ${s}."users" ("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(`CREATE INDEX "IDX_ai_credit_transactions_user_created" ON ${s}."ai_credit_transactions" ("user_id", "created_at")`);
    await queryRunner.query(`CREATE INDEX "IDX_ai_credit_transactions_created" ON ${s}."ai_credit_transactions" ("created_at")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const s = schemaOf(queryRunner);
    for (const table of ["ai_credit_transactions", "ai_credit_accounts", "ai_settings"]) await queryRunner.query(`DROP TABLE ${s}."${table}"`);
  }
}
