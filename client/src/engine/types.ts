/**
 * The model at the centre of RelateDB. Mirrored by the server's `projectDoc.schema.ts`.
 *
 * One rule keeps it honest: a column is a foreign key because a relationship uses it, never because of a flag on
 * the column. Likewise "required" is read from the column's nullability and "one" from its uniqueness, so the
 * diagram, the code, the SQL and the explanations cannot disagree about the same fact.
 */
export const DATA_TYPES = ["int", "bigint", "uuid", "string", "text", "decimal", "float", "boolean", "date", "datetime", "json", "binary"] as const
export type DataType = (typeof DATA_TYPES)[number]

export interface Attribute {
  id: string
  name: string
  type: DataType
  length?: number
  isPrimaryKey: boolean
  nullable: boolean
  unique: boolean
}

export interface Entity {
  id: string
  name: string
  description?: string
  attributes: Attribute[]
  /** Combinations of columns that must be unique together (attribute ids). */
  uniqueGroups: string[][]
}

export type DeleteRule = "cascade" | "restrict" | "set-null"

/** One foreign key column and the key column it points to. A composite foreign key has several pairs. */
export interface ColumnPair {
  fk: string
  pk: string
}

/** A relationship the database really stores: `dependent` holds the foreign key, `principal` is referenced. */
export interface ForeignKeyRelationship {
  id: string
  kind: "one-to-one" | "one-to-many"
  principalId: string
  dependentId: string
  columns: ColumnPair[]
  onDelete: DeleteRule
  /** Which side the learner is reading from. One-to-many seen from the dependent is many-to-one. */
  perspective: "principal" | "dependent"
}

/** A relationship people talk about, stored as two foreign keys in a junction table. */
export interface ManyToManyRelationship {
  id: string
  kind: "many-to-many"
  leftId: string
  rightId: string
  junctionId: string | null
  leftRelId: string | null
  rightRelId: string | null
}

export type Relationship = ForeignKeyRelationship | ManyToManyRelationship

export type Cell = string | number | boolean | null

export interface SampleRow {
  id: string
  values: Record<string, Cell>
}

export interface ProjectDoc {
  version: 1
  entities: Entity[]
  relationships: Relationship[]
  records: Record<string, SampleRow[]>
  positions: Record<string, { x: number; y: number }>
  collapsed: string[]
  /** Keys of suggestions the learner turned down, so they are not offered again. */
  dismissed: string[]
  /** The folder of each generated file, such as `Domain/Users`: by model id, or by `target/name` for the other files. */
  folders?: Record<string, string>
}

export type RelationshipType = "one-to-one" | "one-to-many" | "many-to-one" | "many-to-many"

export const emptyDoc = (): ProjectDoc => ({ version: 1, entities: [], relationships: [], records: {}, positions: {}, collapsed: [], dismissed: [] })
