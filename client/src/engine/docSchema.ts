import { z } from "zod"
import { DATA_TYPES } from "./types"

/** Checks a project file before it is opened. Mirrors the server's projectDoc.schema.ts (Frontend Guide §10). */
const id = z.string().min(1).max(64)
const cell = z.union([z.string(), z.number(), z.boolean(), z.null()])

const attribute = z.object({
  id,
  name: z.string(),
  type: z.enum(DATA_TYPES),
  length: z.number().int().positive().optional(),
  isPrimaryKey: z.boolean(),
  nullable: z.boolean(),
  unique: z.boolean(),
})

const entity = z.object({ id, name: z.string(), description: z.string().optional(), attributes: z.array(attribute), uniqueGroups: z.array(z.array(id)) })

const foreignKey = z.object({
  id,
  kind: z.enum(["one-to-one", "one-to-many"]),
  principalId: id,
  dependentId: id,
  columns: z.array(z.object({ fk: id, pk: id })),
  onDelete: z.enum(["cascade", "restrict", "set-null"]),
  perspective: z.enum(["principal", "dependent"]),
})

const manyToMany = z.object({
  id,
  kind: z.literal("many-to-many"),
  leftId: id,
  rightId: id,
  junctionId: id.nullable(),
  leftRelId: id.nullable(),
  rightRelId: id.nullable(),
})

export const projectDocSchema = z.object({
  version: z.literal(1),
  entities: z.array(entity),
  relationships: z.array(z.union([foreignKey, manyToMany])),
  records: z.record(z.array(z.object({ id, values: z.record(cell) }))),
  positions: z.record(z.object({ x: z.number(), y: z.number() })),
  collapsed: z.array(id),
  dismissed: z.array(z.string()),
  folders: z.record(z.string()).optional(),
})
