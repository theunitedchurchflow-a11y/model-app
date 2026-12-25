import type { Attribute, Cell } from "./types"

/** Reads what was typed into a cell. Text that does not fit the type is kept as typed, so it can be pointed out. */
export function parseCell(attribute: Attribute, text: string): Cell {
  const trimmed = text.trim()
  if (trimmed === "" || trimmed.toUpperCase() === "NULL")
    return attribute.type === "string" || attribute.type === "text" ? (trimmed === "" && !attribute.nullable ? "" : null) : null
  switch (attribute.type) {
    case "int":
    case "bigint":
    case "decimal":
    case "float": {
      const number = Number(trimmed.replace(/,/g, ""))
      return Number.isFinite(number) ? number : trimmed
    }
    case "boolean":
      return /^(true|yes|1)$/i.test(trimmed) ? true : /^(false|no|0)$/i.test(trimmed) ? false : trimmed
    default:
      return text
  }
}
