import { projectDocSchema } from "../docSchema"
import { pascal, sameName, singular } from "../naming"
import type { DataType, ProjectDoc } from "../types"
import { markConventionalKey, rawColumn, type RawEntity, type RawModel } from "./raw"

interface JsonSchema {
  title?: string
  type?: string | string[]
  format?: string
  maxLength?: number
  properties?: Record<string, JsonSchema>
  required?: string[]
  items?: JsonSchema
  $ref?: string
  definitions?: Record<string, JsonSchema>
  $defs?: Record<string, JsonSchema>
  components?: { schemas?: Record<string, JsonSchema> }
  anyOf?: JsonSchema[]
  oneOf?: JsonSchema[]
  allOf?: JsonSchema[]
}

/** A project exported from RelateDB comes back exactly as it was. */
export function parseProjectExport(source: string): ProjectDoc | null {
  try {
    const value = JSON.parse(source) as { relatedb?: unknown; doc?: unknown }
    if (value?.relatedb !== 1) return null
    const parsed = projectDocSchema.safeParse(value.doc)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

export function parseJsonSchema(source: string): RawModel {
  const model: RawModel = { entities: [], links: [], manyToMany: [], warnings: [] }
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch (err) {
    model.warnings.push(`This is not valid JSON: ${(err as Error).message}`)
    return model
  }
  const schemas = collect(value)
  if (schemas.size === 0) model.warnings.push('No object definitions were found. Each model needs "properties", for example inside "$defs".')
  const lists: [string, string][] = []

  for (const [name, schema] of schemas) {
    const entity: RawEntity = { name, attributes: [], uniqueGroups: [] }
    for (const [property, raw] of Object.entries(schema.properties ?? {})) {
      if (!isObject(raw)) continue
      const { schema: p, nullable } = unwrap(raw)
      const optional = nullable || !schema.required?.includes(property)
      const target = refName(p, schemas)
      const listed = p.items ? refName(unwrap(p.items).schema, schemas) : null
      if (listed) lists.push([name, listed])
      else if (target) {
        const stored = Object.keys(schema.properties ?? {}).find((k) => sameName(k, `${property}Id`))
        model.links.push({ dependent: name, principal: target, columns: stored ? [stored] : [], references: [], onDelete: "restrict", oneToOne: false })
      } else {
        const type = typeOf(p)
        entity.attributes.push(
          rawColumn(property, type, { nullable: optional && !sameName(property, "id"), ...(type === "string" && p.maxLength ? { length: p.maxLength } : {}) }),
        )
      }
    }
    model.entities.push(markConventionalKey(entity))
  }

  for (const [owner, item] of lists) {
    if (lists.some(([a, b]) => a === item && b === owner) && owner !== item) {
      if (!model.manyToMany.some(([a, b]) => a === item && b === owner)) model.manyToMany.push([owner, item])
    } else if (!model.links.some((l) => l.dependent === item && l.principal === owner)) {
      const column = model.entities.find((e) => e.name === item)?.attributes.find((a) => sameName(a.name, `${owner}Id`))
      model.links.push({ dependent: item, principal: owner, columns: column ? [column.name] : [], references: [], onDelete: "restrict", oneToOne: false })
    }
  }
  return model
}

function collect(value: unknown): Map<string, JsonSchema> {
  const found = new Map<string, JsonSchema>()
  const add = (name: string, s: unknown) => {
    if (isObject(s) && isObject(s.properties)) found.set(pascal(name), s as JsonSchema)
  }
  if (Array.isArray(value)) value.forEach((s, i) => add((s as JsonSchema)?.title ?? `Model${i + 1}`, s))
  else if (isObject(value)) {
    const root = value as JsonSchema
    if (root.properties) add(root.title ?? "Model", root)
    for (const group of [root.definitions, root.$defs, root.components?.schemas]) for (const [name, s] of Object.entries(group ?? {})) add(name, s)
    // A plain map of name → schema is also common.
    if (found.size === 0) for (const [name, s] of Object.entries(value)) add(name, s)
  }
  return found
}

/** Removes `null` alternatives and single-item wrappers. */
function unwrap(s: JsonSchema): { schema: JsonSchema; nullable: boolean } {
  const options = s.anyOf ?? s.oneOf ?? (s.allOf?.length === 1 ? s.allOf : undefined)
  if (options) {
    const real = options.filter((o) => o.type !== "null")
    if (real.length === 1) return { schema: { ...real[0] }, nullable: real.length < options.length }
  }
  if (Array.isArray(s.type)) return { schema: { ...s, type: s.type.find((t) => t !== "null") }, nullable: s.type.includes("null") }
  return { schema: s, nullable: false }
}

function refName(s: JsonSchema, schemas: Map<string, JsonSchema>): string | null {
  const name = s.$ref?.split("/").pop()
  if (!name) return null
  const wanted = pascal(name)
  return schemas.has(wanted) ? wanted : schemas.has(singular(wanted)) ? singular(wanted) : null
}

function typeOf(s: JsonSchema): DataType {
  if (s.type === "integer") return s.format === "int64" ? "bigint" : "int"
  if (s.type === "number") return s.format === "float" || s.format === "double" ? "float" : "decimal"
  if (s.type === "boolean") return "boolean"
  if (s.type === "object" || s.type === "array") return "json"
  if (s.format === "uuid") return "uuid"
  if (s.format === "date") return "date"
  if (s.format === "date-time") return "datetime"
  if (s.format === "binary" || s.format === "byte") return "binary"
  return "string"
}
