import { z } from "zod";
import { PROJECT_LIMITS } from "../../../config/constants";

/**
 * The shape of a saved project. Mirrors `client/src/engine/types.ts`.
 * It checks structure only: a half-finished or deliberately broken model must still be saveable,
 * because finding and explaining those mistakes is the client engine's job.
 */
const id = z.string().min(1).max(64);
const name = z.string().max(128);
const cell = z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]);

const attribute = z.object({
  id,
  name,
  type: z.enum(["int", "bigint", "uuid", "string", "text", "decimal", "float", "boolean", "date", "datetime", "json", "binary"]),
  length: z.number().int().positive().max(100_000).optional(),
  isPrimaryKey: z.boolean(),
  nullable: z.boolean(),
  unique: z.boolean(),
});

const entity = z.object({
  id,
  name,
  description: z.string().max(1000).optional(),
  attributes: z.array(attribute).max(PROJECT_LIMITS.attributes),
  uniqueGroups: z.array(z.array(id).max(20)).max(20),
});

const foreignKeyRelationship = z.object({
  id,
  kind: z.enum(["one-to-one", "one-to-many"]),
  principalId: id,
  dependentId: id,
  columns: z.array(z.object({ fk: id, pk: id })).max(20),
  onDelete: z.enum(["cascade", "restrict", "set-null"]),
  perspective: z.enum(["principal", "dependent"]),
});

const manyToMany = z.object({
  id,
  kind: z.literal("many-to-many"),
  leftId: id,
  rightId: id,
  junctionId: id.nullable(),
  leftRelId: id.nullable(),
  rightRelId: id.nullable(),
});

export const projectDocSchema = z.object({
  version: z.literal(1),
  entities: z.array(entity).max(PROJECT_LIMITS.entities),
  relationships: z.array(z.union([foreignKeyRelationship, manyToMany])).max(PROJECT_LIMITS.relationships),
  records: z.record(id, z.array(z.object({ id, values: z.record(id, cell) })).max(PROJECT_LIMITS.rowsPerEntity)),
  positions: z.record(id, z.object({ x: z.number().finite(), y: z.number().finite() })),
  collapsed: z.array(id),
  dismissed: z.array(z.string().max(300)).max(1000),
  folders: z.record(z.string().max(200), z.string().max(200)).optional(),
});
