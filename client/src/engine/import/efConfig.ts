import type { DataType, DeleteRule } from "../types"
import { balanced } from "./source"

/** Reads what Entity Framework is told about tables in code: `IEntityTypeConfiguration<T>` classes, and `modelBuilder.Entity<T>()`. */

export interface PropertyConfig {
  required?: boolean
  length?: number
  type?: DataType
  /** Stored through a conversion, so it is a column whatever its type is. */
  converted?: boolean
}

export interface LinkConfig {
  /** The property on this side, unless only its type is given: `HasOne<User>()`. */
  nav?: string
  type?: string
  /** Whether this side holds many of the other: `HasMany`. */
  many: boolean
  /** Whether the other side holds many of this one: `WithMany`. */
  withMany: boolean
  inverse?: string
  foreignKey: string[]
  /** The model that stores a one-to-one: `HasForeignKey<Passport>`. */
  holder?: string
  references: string[]
  onDelete?: DeleteRule
  required?: boolean
  join?: JoinConfig
}

export interface JoinConfig {
  name?: string
  /** A class that is the junction table. */
  type?: string
  sides: LinkConfig[]
}

/** Properties of owned types are named by their path, as their columns are: `Metric_Range_Min`. */
export interface EntityConfig {
  name: string
  key: string[]
  properties: Map<string, PropertyConfig>
  ignored: Set<string>
  unique: string[][]
  /** Owned types, and whether they are stored as columns, as JSON, or in a table of their own. */
  owned: Map<string, "columns" | "json" | "table">
  links: LinkConfig[]
}

interface Call {
  name: string
  types: string
  args: string
}

/** A class that only configures is not a model. */
export const isConfiguration = (code: string): boolean => CONFIGURES.test(code) && !/\{\s*get\b/.test(code)
export const CONFIGURES = /\b(?:EntityTypeBuilder|OwnedNavigationBuilder)</

/** Methods that take a builder, such as `ConfigureBase(builder)`, by name. Several models share them. */
type Helpers = Map<string, { parameter: string; body: string }>

export function parseConfigurations(text: string): Map<string, EntityConfig> {
  const found = new Map<string, EntityConfig>()
  const configOf = (name: string) => {
    const known = found.get(name)
    if (known) return known
    const config: EntityConfig = { name, key: [], properties: new Map(), ignored: new Set(), unique: [], owned: new Map(), links: [] }
    found.set(name, config)
    return config
  }
  const helpers: Helpers = new Map()
  const methods = [
    ...text.matchAll(
      /\b(\w+)(?:<[^<>()]*>)?\s*\(\s*(?:this\s+)?(?:\w+\.)*(?:EntityTypeBuilder|OwnedNavigationBuilder)<\s*(?:[\w.]+\s*,\s*)?(?:\w+\.)*(\w+)\s*>\s+(\w+)\s*\)[^{;=]*(\{|=>)/g,
    ),
  ].map((m) => {
    const from = m.index + m[0].length
    return { name: m[1], type: m[2], parameter: m[3], body: m[4] === "{" ? balanced(text, from - 1).body : text.slice(from, text.indexOf(";", from) + 1) }
  })
  for (const m of methods) if (m.name !== "Configure") helpers.set(m.name, m)
  for (const m of methods) if (m.name === "Configure") readBody(configOf(m.type), m.body, m.parameter, "", helpers)
  for (const m of text.matchAll(/\.Entity(?=<\s*(?:\w+\.)*(\w+)\s*>\s*\()/g)) {
    const [entity, ...calls] = readCalls(text, m.index).calls
    const inner = lambda(entity.args)
    if (inner) readBody(configOf(m[1]), inner.body, inner.parameter, "", helpers)
    if (calls.length > 0) readChain(configOf(m[1]), calls, "", helpers)
  }
  return found
}

/** `.HasOne(x => x.User).WithMany()` as a list of calls, and the position after it. */
function readCalls(text: string, start: number): { calls: Call[]; end: number } {
  const calls: Call[] = []
  let at = start
  for (;;) {
    const m = /^\s*[?!]?\.\s*(\w+)\s*(<(?:[^<>()]|<(?:[^<>]|<[^<>]*>)*>)*>)?\s*(?=\()/.exec(text.slice(at, at + 400))
    if (!m) return { calls, end: at }
    const { body, end } = balanced(text, at + m[0].length, "()")
    calls.push({ name: m[1], types: m[2]?.slice(1, -1).trim() ?? "", args: body.trim() })
    at = end
  }
}

function readBody(config: EntityConfig, body: string, parameter: string, path: string, helpers: Helpers): void {
  // Each helper is followed once on the way down, so that one that calls itself ends.
  const others = (name: string): Helpers => new Map([...helpers].filter(([n]) => n !== name))
  for (const [, name] of body.matchAll(new RegExp(`\\b(\\w+)(?:<[^<>()]*>)?\\s*\\(\\s*${parameter}\\s*\\)`, "g"))) {
    const helper = helpers.get(name)
    if (helper) readBody(config, helper.body, helper.parameter, path, others(name))
  }
  const start = new RegExp(`\\b${parameter}\\b(?=\\s*\\.)`, "g")
  for (let m = start.exec(body); m; m = start.exec(body)) {
    const { calls, end } = readCalls(body, m.index + parameter.length)
    const helper = calls[0] && helpers.get(calls[0].name)
    if (helper) readBody(config, helper.body, helper.parameter, path, others(calls[0].name))
    else if (calls.length > 0) readChain(config, calls, path, helpers)
    // What is inside the brackets was read with the call.
    start.lastIndex = Math.max(end, start.lastIndex)
  }
}

/** `j => j.HasKey("A")` or `je => { … }`. The first of several, when there are more. */
function lambda(args: string): { parameter: string; body: string } | null {
  const m = /^\(?\s*(\w+)\s*\)?\s*=>\s*/.exec(args)
  if (!m) return null
  const rest = args.slice(m[0].length)
  return { parameter: m[1], body: rest.startsWith("{") ? balanced(rest, 0).body : rest }
}

/** Splits at the commas that are not inside brackets. */
function splitArgs(args: string): string[] {
  const parts: string[] = []
  let depth = 0
  let from = 0
  for (let i = 0; i < args.length; i++) {
    if ("({[".includes(args[i])) depth++
    if (")}]".includes(args[i])) depth--
    if (args[i] === "," && depth === 0) {
      parts.push(args.slice(from, i).trim())
      from = i + 1
    }
  }
  return [...parts, args.slice(from).trim()].filter(Boolean)
}

/** The properties named by `x => x.A`, `x => new { x.A, x.B }`, `"A", "B"` or `nameof(X.A)`. */
function membersIn(args: string): string[] {
  const inner = lambda(args)
  if (inner) return [...inner.body.matchAll(new RegExp(`\\b${inner.parameter}\\s*[!?]?\\.\\s*(\\w+)`, "g"))].map((m) => m[1])
  return [...args.matchAll(/nameof\((?:\w+\.)*(\w+)\)|"([^"]+)"/g)].map((m) => m[1] ?? m[2])
}

const isOn = (call: Call | undefined) => call && call.args !== "false"
const lastPart = (type: string) => /(\w+)$/.exec(type)?.[1]

function readChain(config: EntityConfig, calls: Call[], path: string, helpers: Helpers): void {
  const [first, ...rest] = calls
  const find = (name: string) => rest.find((c) => c.name === name)
  const at = (name: string) => (path ? `${path}_${name}` : name)
  const parts = splitArgs(first.args)
  const [named] = parts.length > 0 ? membersIn(parts[0]) : []
  switch (first.name) {
    case "HasKey":
      if (!path) config.key = membersIn(first.args)
      return
    case "Ignore":
      if (named) config.ignored.add(at(named))
      return
    case "HasIndex":
      if (isOn(find("IsUnique"))) config.unique.push(membersIn(parts[0]).map(at))
      return
    case "HasAlternateKey":
      config.unique.push(membersIn(first.args).map(at))
      return
    case "Property":
      if (named) config.properties.set(at(named), { ...config.properties.get(at(named)), ...propertyConfig(rest) })
      return
    case "OwnsOne":
    case "OwnsMany":
    case "ComplexProperty": {
      if (!named) return
      const inner = parts[1] ? lambda(parts[1]) : null
      const isJson = find("ToJson") !== undefined || /\.\s*ToJson\s*\(/.test(inner?.body ?? "")
      config.owned.set(at(named), isJson ? "json" : first.name === "OwnsMany" ? "table" : "columns")
      if (inner && !isJson) readBody(config, inner.body, inner.parameter, at(named), helpers)
      return
    }
    case "HasOne":
    case "HasMany": {
      const link = path ? null : readLink(calls)
      if (link) config.links.push(link)
    }
  }
}

function propertyConfig(calls: Call[]): PropertyConfig {
  const config: PropertyConfig = {}
  for (const c of calls) {
    if (c.name === "IsRequired") config.required = isOn(c) === true
    const length = c.name === "HasMaxLength" ? /^(?:\w+\s*:\s*)?(\d+)$/.exec(c.args)?.[1] : undefined
    if (length) config.length = Number(length)
    if (c.name === "HasColumnType" && config.type !== "json") Object.assign(config, columnType(/"([^"]+)"/.exec(c.args)?.[1] ?? ""))
    if (c.name === "HasConversion") {
      config.converted = true
      if (/^string$/i.test(c.types)) config.type = "string"
      else if (/^(?:int|short|byte|long)$/.test(c.types)) config.type = "int"
      else if (/Json|Serialize/.test(c.args)) config.type = "json"
    }
  }
  return config
}

function columnType(text: string): PropertyConfig {
  if (/^(?:n?varchar\(max\)|n?text)/i.test(text)) return { type: "text" }
  if (/^jsonb?$/i.test(text)) return { type: "json" }
  if (/^date$/i.test(text)) return { type: "date" }
  if (/^(?:decimal|numeric|money)/i.test(text)) return { type: "decimal" }
  const length = /^n?(?:var)?char\((\d+)\)/i.exec(text)?.[1]
  return length ? { length: Number(length) } : {}
}

/** Only what the database itself does counts. `ClientSetNull` and `NoAction` leave it to refuse. */
const onDeleteOf = (text: string): DeleteRule => (/\.Cascade\b/.test(text) ? "cascade" : /\.SetNull\b/.test(text) ? "set-null" : "restrict")

function readLink([has, ...rest]: Call[]): LinkConfig | null {
  const find = (name: string) => rest.find((c) => c.name === name)
  const back = find("WithMany") ?? find("WithOne")
  if (!back) return null
  const [key, principal, onDelete, required, using] = ["HasForeignKey", "HasPrincipalKey", "OnDelete", "IsRequired", "UsingEntity"].map(find)
  const [nav] = membersIn(has.args)
  const [inverse] = membersIn(back.args)
  const type = lastPart(has.types)
  const holder = key && lastPart(key.types)
  return {
    ...(nav ? { nav } : {}),
    ...(type ? { type } : {}),
    many: has.name === "HasMany",
    withMany: back.name === "WithMany",
    ...(inverse ? { inverse } : {}),
    foreignKey: key ? membersIn(key.args) : [],
    ...(holder ? { holder } : {}),
    references: principal ? membersIn(principal.args) : [],
    ...(onDelete ? { onDelete: onDeleteOf(onDelete.args) } : {}),
    ...(required ? { required: isOn(required) === true } : {}),
    ...(using ? { join: readJoin(using) } : {}),
  }
}

function readJoin(using: Call): JoinConfig {
  const parts = splitArgs(using.args)
  const name = /^"([^"]+)"$/.exec(parts[0] ?? "")?.[1] ?? /\.\s*ToTable\s*\(\s*"([^"]+)"/.exec(using.args)?.[1]
  const type = /^Dictionary</.test(using.types) ? undefined : lastPart(using.types)
  const sides = parts.flatMap((part) => {
    const inner = lambda(part)
    const calls = inner && /^\w+\s*\.\s*HasOne\b/.test(inner.body) ? readCalls(inner.body, inner.parameter.length).calls : []
    return calls.length > 0 ? (readLink(calls) ?? []) : []
  })
  return { ...(name ? { name } : {}), ...(type ? { type } : {}), sides }
}
