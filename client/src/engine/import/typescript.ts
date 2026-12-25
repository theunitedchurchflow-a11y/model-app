import { camel, sameName } from "../naming"
import type { Attribute, DataType } from "../types"
import { markConventionalKey, rawColumn, type RawEntity, type RawModel } from "./raw"
import { balanced, deleteRule, stripComments } from "./source"

const TS_TYPES: Record<string, DataType> = {
  number: "int",
  bigint: "bigint",
  string: "string",
  boolean: "boolean",
  Date: "datetime",
  Decimal: "decimal",
  object: "json",
  any: "json",
  unknown: "json",
}

const COLUMN_TYPES: [RegExp, DataType][] = [
  [/^(uuid)$/, "uuid"],
  [/^(bigint|int8)$/, "bigint"],
  [/^(int|integer|int4|smallint|tinyint)$/, "int"],
  [/^(varchar|char|nvarchar|enum|simple-enum)$/, "string"],
  [/^(text|longtext)$/, "text"],
  [/^(decimal|numeric|money)$/, "decimal"],
  [/^(float|double|real|double precision)$/, "float"],
  [/^(bool|boolean|bit)$/, "boolean"],
  [/^date$/, "date"],
  [/^(timestamp|timestamptz|datetime|datetime2|time|timestamp .*)$/, "datetime"],
  [/^(json|jsonb|simple-json)$/, "json"],
]

interface Member {
  name: string
  type: string
  optional: boolean
  decorators: { name: string; args: string }[]
}

interface Reference {
  owner: string
  member: Member
  target: string
  many: boolean
}

/** Reads TypeORM entities, and plain interfaces or classes where property names carry the meaning. */
export function parseTypescript(source: string): RawModel {
  const text = stripComments(source)
  const blocks = findBlocks(text)
  const names = new Set(blocks.map((b) => b.name))
  const enums = new Set([...text.matchAll(/\benum\s+(\w+)/g)].map((m) => m[1]))
  const model: RawModel = { entities: [], links: [], manyToMany: [], warnings: [] }
  const references: Reference[] = []

  for (const block of blocks) {
    const entity: RawEntity = { name: block.name, attributes: [], uniqueGroups: [] }
    for (const member of findMembers(block.body)) {
      const relation = member.decorators.find((d) => /^(ManyToOne|OneToMany|OneToOne|ManyToMany)$/.test(d.name))
      const bare = member.type.replace(/\s*\|\s*(null|undefined)\b/g, "").trim()
      const list = /^(?:Array|Relation|ReadonlyArray|Set|Collection)<\s*(\w+)(?:\[\])?\s*>$/.exec(bare) ?? /^(\w+)\[\]$/.exec(bare)
      const target = relation ? (/=>\s*(\w+)/.exec(relation.args)?.[1] ?? list?.[1] ?? bare) : (list?.[1] ?? bare)
      if (relation || names.has(target)) {
        references.push({ owner: block.name, member, target, many: relation ? /ToMany$/.test(relation.name) : list !== null })
        continue
      }
      const attribute = toAttribute(member, bare, enums)
      if (attribute) entity.attributes.push(attribute)
      else model.warnings.push(`${block.name}.${member.name} has the type ${member.type}, which is not a column or a known model, so it was skipped.`)
    }
    for (const m of block.decorators.matchAll(/@(?:Unique|Index)\(\s*(?:"[^"]*"\s*,\s*)?\[([^\]]+)\]\s*(,\s*\{[^}]*unique:\s*true)?/g)) {
      if (!m[0].startsWith("@Unique") && !m[2]) continue
      const columns = [...m[1].matchAll(/["'](\w+)["']/g)].map((x) => x[1])
      if (columns.length === 1) entity.attributes.filter((a) => a.name === columns[0]).forEach((a) => (a.unique = true))
      else entity.uniqueGroups.push(columns)
    }
    model.entities.push(markConventionalKey(entity))
  }
  if (blocks.length === 0) model.warnings.push("No classes, interfaces or object types were found.")
  for (const r of references)
    if (names.has(r.target)) link(model, r, references)
    else model.warnings.push(`${r.owner}.${r.member.name} refers to ${r.target}, which is not in what you pasted.`)
  return model
}

function findBlocks(text: string) {
  const found: { name: string; decorators: string; body: string }[] = []
  for (const m of text.matchAll(
    /((?:@\w+\((?:[^()]|\([^()]*\))*\)\s*)*)(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|interface|type)\s+(\w+)[^{;=]*(?:=\s*)?\{/g,
  )) {
    found.push({ name: m[2], decorators: m[1], body: balanced(text, m.index + m[0].length - 1).body })
  }
  return found
}

function findMembers(body: string): Member[] {
  const members: Member[] = []
  let decorators: Member["decorators"] = []
  let i = 0
  while (i < body.length) {
    const rest = body.slice(i)
    const space = /^[\s;,]+/.exec(rest)
    if (space) {
      i += space[0].length
      continue
    }
    const decorator = /^@(\w+)\s*(\()?/.exec(rest)
    if (decorator) {
      if (decorator[2]) {
        const { body: args, end } = balanced(body, i + decorator[0].length - 1, "()")
        decorators.push({ name: decorator[1], args })
        i = end
      } else {
        decorators.push({ name: decorator[1], args: "" })
        i += decorator[0].length
      }
      continue
    }
    const property = /^(?:(?:public|private|protected|readonly|declare)\s+)*["']?(\w+)["']?\s*([?!])?\s*:\s*([^;,\n={]+(?:\{[^}]*\})?)/.exec(rest)
    if (property) {
      members.push({ name: property[1], type: property[3].trim(), optional: property[2] === "?" || /\|\s*(null|undefined)/.test(property[3]), decorators })
      decorators = []
      i += property[0].length
      const initializer = /^\s*=[^;\n]*/.exec(body.slice(i))
      if (initializer) i += initializer[0].length
      continue
    }
    // A method or constructor: skip its body.
    decorators = []
    const brace = rest.search(/[{\n;]/)
    if (brace < 0) break
    i = rest[brace] === "{" ? balanced(body, i + brace).end : i + brace + 1
  }
  return members
}

function toAttribute(member: Member, bare: string, enums: Set<string>): Attribute | null {
  const decorator = member.decorators.find((d) => /Column$/.test(d.name))
  const args = decorator?.args ?? ""
  const declared = (/^\s*["']([^"']+)["']/.exec(args)?.[1] ?? /type:\s*["']([^"']+)["']/.exec(args)?.[1])?.toLowerCase()
  const fromColumn = declared ? COLUMN_TYPES.find(([p]) => p.test(declared))?.[1] : undefined
  const fromTs = enums.has(bare) || /^["']/.test(bare) ? "string" : /^\{|^Record</.test(bare) ? "json" : TS_TYPES[bare]
  const generatedDate = decorator && /^(Create|Update|Delete)DateColumn$/.test(decorator.name)
  // `number` covers whole and fractional values, so money-like names decide.
  const money = fromTs === "int" && /price|total|amount|cost|salary|balance|rate/i.test(member.name)
  const type = fromColumn ?? (generatedDate ? "datetime" : money ? "decimal" : fromTs)
  if (!type) return null
  const length = /length:\s*(\d+)/.exec(args)?.[1]
  const isPrimaryKey = decorator !== undefined && /^Primary/.test(decorator.name)
  return rawColumn(member.name, type, {
    isPrimaryKey,
    nullable: !isPrimaryKey && (/nullable:\s*true/.test(args) || decorator?.name === "DeleteDateColumn" || member.optional),
    unique: /unique:\s*true/.test(args),
    ...(length && type === "string" ? { length: Number(length) } : {}),
  })
}

function link(model: RawModel, r: Reference, all: Reference[]): void {
  const relation = r.member.decorators.find((d) => /To(One|Many)$/.test(d.name))
  const inverse = all.filter((o) => o.owner === r.target && o.target === r.owner && o !== r)
  const owner = model.entities.find((e) => e.name === r.owner)!
  const join = r.member.decorators.find((d) => d.name === "JoinColumn")

  if (relation?.name === "ManyToMany" || (!relation && r.many && inverse.some((o) => o.many))) {
    if (!model.manyToMany.some(([a, b]) => (a === r.owner && b === r.target) || (a === r.target && b === r.owner))) model.manyToMany.push([r.owner, r.target])
    return
  }
  if (r.many) {
    if (inverse.some((o) => !o.many)) return // the other side stores the key
    const child = model.entities.find((e) => e.name === r.target)!
    const column = child.attributes.find((a) => sameName(a.name, `${r.owner}Id`))
    model.links.push({ dependent: r.target, principal: r.owner, columns: column ? [column.name] : [], references: [], onDelete: "restrict", oneToOne: false })
    return
  }
  const partner = inverse.find((o) => !o.many)
  if (relation?.name === "OneToOne" && !join) return
  const existing = joinColumns(join?.args) ?? [owner.attributes.find((a) => sameName(a.name, `${r.member.name}Id`))?.name].filter((n) => n !== undefined)
  if (!relation && existing.length === 0 && partner && all.indexOf(partner) < all.indexOf(r)) return
  const optional = /nullable:\s*false/.test(relation?.args ?? "") ? false : r.member.optional || relation !== undefined
  const key = model.entities.find((e) => e.name === r.target)?.attributes.filter((a) => a.isPrimaryKey) ?? []
  // TypeORM creates the join column even when the class does not list it, so the table really has it.
  if (relation && key.length === 1) {
    if (existing.length === 0) existing.push(camel(`${r.member.name} ${key[0].name}`))
    if (existing.length === 1 && !owner.attributes.some((a) => sameName(a.name, existing[0])))
      owner.attributes.push(rawColumn(existing[0], key[0].type, { nullable: optional }))
  }
  const oneToOne = relation ? relation.name === "OneToOne" : partner !== undefined && !inverse.some((o) => o.many) && r.owner !== r.target
  model.links.push({
    dependent: r.owner,
    principal: r.target,
    columns: existing,
    references: [],
    onDelete: deleteRule(/onDelete:\s*["']([^"']+)["']/.exec(relation?.args ?? "")?.[1] ?? ""),
    oneToOne,
  })
}

function joinColumns(args?: string): string[] | null {
  const names = [...(args ?? "").matchAll(/(?<!referencedColumn)\bname:\s*["'](\w+)["']/gi)].map((m) => m[1])
  return names.length > 0 ? names : null
}
