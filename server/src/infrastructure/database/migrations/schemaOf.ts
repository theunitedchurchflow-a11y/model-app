import type { QueryRunner } from "typeorm";

/** The quoted schema every migration must write to. This database is shared, so `public` is refused. */
export function schemaOf(queryRunner: QueryRunner): string {
  const { schema } = queryRunner.connection.options as { schema?: string };
  if (!schema || schema === "public") throw new Error("RelateDB migrations need their own schema");
  return `"${schema}"`;
}
