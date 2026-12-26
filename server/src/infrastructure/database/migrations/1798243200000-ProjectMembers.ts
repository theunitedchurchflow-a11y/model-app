import type { MigrationInterface, QueryRunner } from "typeorm";
import { schemaOf } from "./schemaOf";

/** The people a project is shared with, and what each may do. */
export class ProjectMembers1798243200000 implements MigrationInterface {
  name = "ProjectMembers1798243200000";

  async up(queryRunner: QueryRunner): Promise<void> {
    const s = schemaOf(queryRunner);
    await queryRunner.query(`
      CREATE TABLE ${s}."project_members" (
        "project_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "role" varchar(10) NOT NULL,
        "added_by_id" uuid,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_project_members" PRIMARY KEY ("project_id", "user_id"),
        CONSTRAINT "CHK_project_members_role" CHECK ("role" IN ('viewer', 'editor', 'manager')),
        CONSTRAINT "FK_project_members_project" FOREIGN KEY ("project_id") REFERENCES ${s}."projects" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_project_members_user" FOREIGN KEY ("user_id") REFERENCES ${s}."users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_project_members_added_by" FOREIGN KEY ("added_by_id") REFERENCES ${s}."users" ("id") ON DELETE SET NULL
      )`);
    await queryRunner.query(`CREATE INDEX "IDX_project_members_user" ON ${s}."project_members" ("user_id")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE ${schemaOf(queryRunner)}."project_members"`);
  }
}
