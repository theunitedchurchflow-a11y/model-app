import type { MigrationInterface, QueryRunner } from "typeorm";
import { schemaOf } from "./schemaOf";

/** People a project was shared with before they had an account. */
export class ProjectInvitations1798502400000 implements MigrationInterface {
  name = "ProjectInvitations1798502400000";

  async up(queryRunner: QueryRunner): Promise<void> {
    const s = schemaOf(queryRunner);
    await queryRunner.query(`
      CREATE TABLE ${s}."project_invitations" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "project_id" uuid NOT NULL,
        "email" varchar(254) NOT NULL,
        "role" varchar(10) NOT NULL,
        "token_hash" char(64) NOT NULL,
        "invited_by_id" uuid,
        "expires_at" timestamptz NOT NULL,
        "accepted_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_project_invitations" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_project_invitations_project_email" UNIQUE ("project_id", "email"),
        CONSTRAINT "UQ_project_invitations_token_hash" UNIQUE ("token_hash"),
        CONSTRAINT "CHK_project_invitations_role" CHECK ("role" IN ('viewer', 'editor', 'manager')),
        CONSTRAINT "FK_project_invitations_project" FOREIGN KEY ("project_id") REFERENCES ${s}."projects" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_project_invitations_invited_by" FOREIGN KEY ("invited_by_id") REFERENCES ${s}."users" ("id") ON DELETE SET NULL
      )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE ${schemaOf(queryRunner)}."project_invitations"`);
  }
}
