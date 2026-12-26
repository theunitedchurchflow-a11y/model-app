import type { Attribute, Cell } from "./types"

/** Words PostgreSQL reserves. A table called Order or User has to be quoted, and quoted the same way everywhere. */
const RESERVED = new Set(
  "all analyse analyze and any array as asc asymmetric authorization between binary both case cast check collate column constraint create cross current_date current_time current_timestamp current_user default deferrable desc distinct do else end except false fetch for foreign freeze from full grant group having ilike in initially inner intersect into is isnull join lateral leading left like limit localtime natural not notnull null offset on only or order outer overlaps placing primary references returning right select session_user similar some symmetric table then to trailing true union unique user using variadic verbose when where window with".split(
    " ",
  ),
)

export const ident = (name: string): string =>
  /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !RESERVED.has(name.toLowerCase()) ? name : `"${name.replace(/"/g, '""')}"`

export const literal = (value: Cell | undefined, attribute?: Attribute): string => {
  if (value === null || value === undefined) return "NULL"
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE"
  if (typeof value === "number") return String(value)
  return `'${value.replace(/'/g, "''")}'${attribute?.type === "json" ? "::jsonb" : ""}`
}

export function sqlType(a: Attribute): string {
  const types: Record<Attribute["type"], string> = {
    int: "INTEGER",
    bigint: "BIGINT",
    uuid: "UUID",
    string: `VARCHAR(${a.length ?? 255})`,
    text: "TEXT",
    decimal: "NUMERIC(12, 2)",
    float: "DOUBLE PRECISION",
    boolean: "BOOLEAN",
    date: "DATE",
    datetime: "TIMESTAMP",
    json: "JSONB",
    binary: "BYTEA",
  }
  return types[a.type]
}

export const DELETE_RULE_SQL = { cascade: "ON DELETE CASCADE", restrict: "ON DELETE RESTRICT", "set-null": "ON DELETE SET NULL" } as const
