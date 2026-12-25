import type { MigrationInterface, QueryRunner } from "typeorm";

/** Every table is schema-qualified: this database is shared, and nothing here may touch another application's tables. */
export class InitialSchema1766700000000 implements MigrationInterface {
  name = "InitialSchema1766700000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    const s = schemaOf(queryRunner);
    await queryRunner.query(`
      CREATE TABLE ${s}."users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" varchar(254) NOT NULL,
        "name" varchar(80) NOT NULL,
        "password_hash" varchar(255) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz,
        CONSTRAINT "PK_users" PRIMARY KEY ("id")
      )`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_users_email" ON ${s}."users" ("email")`);
    await queryRunner.query(`
      CREATE TABLE ${s}."sessions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "token_hash" char(64) NOT NULL,
        "expires_at" timestamptz NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_sessions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_sessions_user" FOREIGN KEY ("user_id") REFERENCES ${s}."users" ("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_sessions_token_hash" ON ${s}."sessions" ("token_hash")`);
    await queryRunner.query(`CREATE INDEX "IDX_sessions_user" ON ${s}."sessions" ("user_id")`);
    await queryRunner.query(`
      CREATE TABLE ${s}."projects" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "name" varchar(120) NOT NULL,
        "description" varchar(500) NOT NULL DEFAULT '',
        "doc" jsonb NOT NULL,
        "entity_count" integer NOT NULL DEFAULT 0,
        "relationship_count" integer NOT NULL DEFAULT 0,
        "revision" integer NOT NULL DEFAULT 1,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz,
        CONSTRAINT "PK_projects" PRIMARY KEY ("id"),
        CONSTRAINT "FK_projects_user" FOREIGN KEY ("user_id") REFERENCES ${s}."users" ("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(`CREATE INDEX "IDX_projects_user_updated" ON ${s}."projects" ("user_id", "updated_at")`);
    await queryRunner.query(`
      CREATE TABLE ${s}."lesson_progress" (
        "user_id" uuid NOT NULL,
        "lesson_id" varchar(60) NOT NULL,
        "exercise_done" boolean NOT NULL DEFAULT false,
        "quiz_score" integer,
        "quiz_total" integer,
        "completed_at" timestamptz,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_lesson_progress" PRIMARY KEY ("user_id", "lesson_id"),
        CONSTRAINT "FK_lesson_progress_user" FOREIGN KEY ("user_id") REFERENCES ${s}."users" ("id") ON DELETE CASCADE
      )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const s = schemaOf(queryRunner);
    for (const table of ["lesson_progress", "projects", "sessions", "users"]) await queryRunner.query(`DROP TABLE ${s}."${table}"`);
  }
}

function schemaOf(queryRunner: QueryRunner): string {
  const { schema } = queryRunner.connection.options as { schema?: string };
  if (!schema || schema === "public") throw new Error("RelateDB migrations need their own schema");
  return `"${schema}"`;
}
