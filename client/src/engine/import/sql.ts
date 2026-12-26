import type { DataType, DeleteRule } from "../types"
import { rawColumn, type RawEntity, type RawLink, type RawModel } from "./raw"

interface Token {
  text: string
  /** Quoted identifiers are never keywords. */
  quoted: boolean
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  const pattern = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"((?:[^"]|"")+)"|`([^`]+)`|\[([A-Za-z_][^\]]*)\]|[A-Za-z_][\w$]*|\d+(?:\.\d+)?|::|[(),;.=]|\S/g
  for (const m of source.matchAll(pattern)) {
    if (m[0].startsWith("--") || m[0].startsWith("/*")) continue
    const quoted = m[1] ?? m[2] ?? m[3]
    tokens.push({ text: quoted?.replace(/""/g, '"') ?? m[0], quoted: quoted !== undefined })
  }
  return tokens
}

const TYPES: [RegExp, DataType][] = [
  [/^(uuid|uniqueidentifier)$/, "uuid"],
  [/^(bigint|bigserial|int8|serial8)$/, "bigint"],
  [/^(int|integer|int4|int2|smallint|tinyint|mediumint|serial|smallserial)$/, "int"],
  [/^(varchar|nvarchar|char|nchar|character|varchar2|enum|citext)$/, "string"],
  [/^(text|ntext|longtext|mediumtext|tinytext|clob)$/, "text"],
  [/^(decimal|numeric|money|number|smallmoney)$/, "decimal"],
  [/^(float|real|double|float4|float8)$/, "float"],
  [/^(bool|boolean|bit)$/, "boolean"],
  [/^date$/, "date"],
  [/^(timestamp|timestamptz|datetime|datetime2|datetimeoffset|smalldatetime|time)$/, "datetime"],
  [/^(json|jsonb)$/, "json"],
  [/^(bytea|binary|varbinary|blob|tinyblob|mediumblob|longblob|image|rowversion)$/, "binary"],
]

/** Walks a token list. Every read is bounds-safe, so half-written SQL cannot throw. */
class Cursor {
  constructor(
    readonly tokens: Token[],
    public at = 0,
  ) {}
  get done() {
    return this.at >= this.tokens.length
  }
  is(...wanted: string[]): boolean {
    return wanted.every((w, i) => {
      const t = this.tokens[this.at + i]
      return t !== undefined && !t.quoted && t.text.toUpperCase() === w
    })
  }
  take(...wanted: string[]): boolean {
    if (!this.is(...wanted)) return false
    this.at += wanted.length
    return true
  }
  next(): string {
    return this.tokens[this.at++]?.text ?? ""
  }
  /** `schema.table` → `table` */
  name(): string {
    let name = this.next()
    while (this.take(".")) name = this.next()
    return name
  }
  /** The tokens inside the next pair of brackets. */
  group(): Token[] {
    if (!this.take("(")) return []
    const start = this.at
    for (let depth = 1; !this.done;) {
      const t = this.tokens[this.at++]
      if (!t.quoted && t.text === "(") depth++
      if (!t.quoted && t.text === ")" && --depth === 0) return this.tokens.slice(start, this.at - 1)
    }
    return this.tokens.slice(start)
  }
}

function splitByComma(tokens: Token[]): Token[][] {
  const parts: Token[][] = [[]]
  let depth = 0
  for (const t of tokens) {
    if (!t.quoted && t.text === "(") depth++
    if (!t.quoted && t.text === ")") depth--
    if (!t.quoted && t.text === "," && depth === 0) parts.push([])
    else parts[parts.length - 1].push(t)
  }
  return parts.filter((p) => p.length > 0)
}

const names = (tokens: Token[]): string[] => splitByComma(tokens).map((p) => p[0].text)

export function parseSql(source: string): RawModel {
  const model: RawModel = { entities: [], links: [], manyToMany: [], exact: true, warnings: [] }
  const c = new Cursor(tokenize(source))
  while (!c.done) {
    if (c.take("CREATE")) {
      while (c.take("TEMP") || c.take("TEMPORARY") || c.take("GLOBAL") || c.take("LOCAL") || c.take("UNLOGGED"));
      if (c.take("TABLE")) parseTable(c, model)
      else if (c.take("UNIQUE", "INDEX")) parseUniqueIndex(c, model)
    } else if (c.take("ALTER", "TABLE")) parseAlter(c, model)
    else c.at++
  }
  if (model.entities.length === 0) model.warnings.push("No complete CREATE TABLE statements were found.")
  // A foreign key that is unique can be used only once per parent.
  for (const link of model.links) {
    const entity = model.entities.find((e) => same(e.name, link.dependent))
    if (entity) link.oneToOne = isUnique(entity, link.columns)
  }
  return model
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

function isUnique(entity: RawEntity, columns: string[]): boolean {
  const has = (n: string) => columns.some((c) => same(c, n))
  const key = entity.attributes.filter((a) => a.isPrimaryKey)
  return (
    (key.length > 0 && key.every((a) => has(a.name))) || entity.attributes.some((a) => a.unique && has(a.name)) || entity.uniqueGroups.some((g) => g.every(has))
  )
}

function parseTable(c: Cursor, model: RawModel): void {
  c.take("IF", "NOT", "EXISTS")
  const entity: RawEntity = { name: c.name(), attributes: [], uniqueGroups: [] }
  const body = c.group()
  if (body.length === 0) {
    model.warnings.push(`${entity.name || "A table"} has no column list, so it was skipped.`)
    return
  }
  for (const part of splitByComma(body)) {
    const p = new Cursor(part)
    if (!parseConstraint(p, entity, model)) parseColumn(p, entity, model)
  }
  model.entities.push(entity)
}

function markKey(entity: RawEntity, columns: string[]): void {
  for (const a of entity.attributes) if (columns.some((n) => same(n, a.name))) Object.assign(a, { isPrimaryKey: true, nullable: false })
}

function markUnique(entity: RawEntity, columns: string[]): void {
  if (columns.length > 1) entity.uniqueGroups.push(columns)
  else for (const a of entity.attributes) if (same(a.name, columns[0] ?? "")) a.unique = true
}

/** Handles PRIMARY KEY (…), UNIQUE (…) and FOREIGN KEY (…). Returns false when the text is an ordinary column. */
function parseConstraint(p: Cursor, entity: RawEntity, model: RawModel): boolean {
  if (p.take("CONSTRAINT")) p.next()
  if (p.take("PRIMARY", "KEY")) {
    while (!p.done && !p.is("(")) p.at++ // SQL Server: PRIMARY KEY CLUSTERED (…)
    markKey(entity, names(p.group()))
    return true
  }
  if (p.is("UNIQUE") || p.is("KEY") || p.is("INDEX")) {
    const unique = p.take("UNIQUE")
    while (!p.done && !p.is("(")) p.at++
    const columns = names(p.group())
    if (unique) markUnique(entity, columns)
    return true
  }
  if (p.take("FOREIGN", "KEY")) {
    while (!p.done && !p.is("(")) p.at++
    const columns = names(p.group())
    if (p.take("REFERENCES")) model.links.push(reference(p, entity.name, columns))
    return true
  }
  return p.is("CHECK") || p.is("EXCLUDE") || p.is("LIKE")
}

function reference(p: Cursor, dependent: string, columns: string[]): RawLink {
  const principal = p.name()
  const references = names(p.group())
  let onDelete: DeleteRule = "restrict"
  while (!p.done) {
    if (p.take("ON", "DELETE")) onDelete = p.take("CASCADE") ? "cascade" : p.take("SET", "NULL") ? "set-null" : "restrict"
    else p.at++
  }
  return { dependent, principal, columns, references, onDelete, oneToOne: false }
}

function parseColumn(p: Cursor, entity: RawEntity, model: RawModel): void {
  const name = p.next()
  const typeName = p.next().toLowerCase()
  if (!name || !typeName) return
  const size = p.group()
  const known = TYPES.find(([pattern]) => pattern.test(typeName))?.[1]
  if (!known) model.warnings.push(`${entity.name}.${name} uses the type ${typeName}, which was read as text.`)
  const type = typeName === "tinyint" && size[0]?.text === "1" ? "boolean" : (known ?? "string")
  const length = type === "string" && /^\d+$/.test(size[0]?.text ?? "") ? Number(size[0].text) : undefined
  const attribute = rawColumn(name, type, { nullable: true, ...(length ? { length } : {}) })
  while (!p.done) {
    if (p.take("NOT", "NULL")) attribute.nullable = false
    else if (p.take("PRIMARY", "KEY")) Object.assign(attribute, { isPrimaryKey: true, nullable: false })
    else if (p.take("UNIQUE")) attribute.unique = true
    else if (p.take("REFERENCES")) model.links.push(reference(p, entity.name, [name]))
    else p.at++
  }
  entity.attributes.push(attribute)
}

function parseUniqueIndex(c: Cursor, model: RawModel): void {
  while (!c.done && !c.take("ON")) c.at++
  const table = c.name()
  while (!c.done && !c.is("(") && !c.is(";")) c.at++
  const columns = names(c.group())
  const partial = c.is("WHERE") // unique only for some rows, so it proves nothing
  const entity = model.entities.find((e) => same(e.name, table))
  if (entity && !partial) markUnique(entity, columns)
}

function parseAlter(c: Cursor, model: RawModel): void {
  c.take("IF", "EXISTS")
  c.take("ONLY")
  const table = c.name()
  const start = c.at
  while (!c.done && !c.is(";")) c.at++
  const entity = model.entities.find((e) => same(e.name, table))
  if (!entity) return
  for (const part of splitByComma(c.tokens.slice(start, c.at))) {
    const p = new Cursor(part)
    if (p.take("WITH")) p.at++ // SQL Server: WITH CHECK ADD
    if (p.take("ADD")) parseConstraint(p, entity, model)
  }
}
