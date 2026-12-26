import { camel, sameName } from "../naming"
import type { Attribute, DataType } from "../types"
import { isBaseName, isOnlyABase, missingKeys, onlyOnce, withInherited, type TypeSource } from "./inherit"
import { markConventionalKey, rawColumn, skippedColumns, type RawEntity, type RawModel } from "./raw"
import { balanced, deleteRule, enumNames, stripComments } from "./source"

const TS_TYPES: Record<string, DataType> = {
  number: "int",
  bigint: "bigint",
  string: "string",
  boolean: "boolean",
  Date: "datetime",
  Buffer: "binary",
  Uint8Array: "binary",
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
  [/^(bytea|binary|varbinary|blob|tinyblob|mediumblob|longblob|image)$/, "binary"],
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

/**
 * Reads TypeORM entities, and plain interfaces or classes where property names carry the meaning.
 * `known` holds models that are not in the source but that it may refer to.
 */
export function parseTypescript(source: string, known: RawEntity[] = []): RawModel {
  const text = stripComments(source).replace(/^[ \t]*import\b[^;]*?\bfrom\s*["'][^"'\n]+["'];?/gm, "")
  const blocks = onlyOnce(findBlocks(text))
  const tables = blocks.filter((b) => b.isTable && !isOnlyABase(b, blocks))
  const names = new Set(tables.map((b) => b.name))
  const enums = enumNames(text)
  const others = known.filter((k) => !names.has(k.name) && !enums.has(k.name) && !(k.name in TS_TYPES))
  const linkable = new Set([...names, ...others.map((k) => k.name)])
  const model: RawModel = { entities: [], links: [], manyToMany: [], warnings: [] }
  const references: Reference[] = []
  const keys = missingKeys("id", TS_TYPES, known)
  const skipped = skippedColumns()

  for (const block of tables) {
    const entity: RawEntity = { name: block.name, attributes: [], uniqueGroups: [] }
    const { members, missing } = withInherited(block, blocks, findMembers)
    if (missing[0]) entity.missingBase = missing[0].name
    for (const member of members) {
      const relation = member.decorators.find((d) => /^(ManyToOne|OneToMany|OneToOne|ManyToMany)$/.test(d.name))
      const bare = member.type.replace(/\s*\|\s*(null|undefined)\b/g, "").trim()
      const list = /^(?:Array|Relation|ReadonlyArray|Set|Collection)<\s*(\w+)(?:\[\])?\s*>$/.exec(bare) ?? /^(\w+)\[\]$/.exec(bare)
      const target = relation ? (/=>\s*(\w+)/.exec(relation.args)?.[1] ?? list?.[1] ?? bare) : (list?.[1] ?? bare)
      if (relation || linkable.has(target)) {
        // A base that is a table of its own keeps its relationships; only its columns are repeated.
        if (member.owner !== block.name && names.has(member.owner)) continue
        references.push({ owner: block.name, member, target, many: relation ? /ToMany$/.test(relation.name) : list !== null })
        continue
      }
      const attribute = toAttribute(member, bare, enums)
      if (attribute) entity.attributes.push(attribute)
      else {
        skipped.add(member.type, `${block.name}.${member.name}`)
        entity.unread = [...(entity.unread ?? []), member.name]
      }
    }
    for (const m of block.decorators.matchAll(/@(?:Unique|Index)\(\s*(?:"[^"]*"\s*,\s*)?\[([^\]]+)\]\s*(,\s*\{[^}]*unique:\s*true)?/g)) {
      if (!m[0].startsWith("@Unique") && !m[2]) continue
      const columns = [...m[1].matchAll(/["'](\w+)["']/g)].map((x) => x[1])
      if (columns.length === 1) entity.attributes.filter((a) => a.name === columns[0]).forEach((a) => (a.unique = true))
      else entity.uniqueGroups.push(columns)
    }
    const keyed = markConventionalKey(entity)
    keys.fill(keyed, missing[0])
    model.entities.push(keyed)
  }
  model.warnings.push(...skipped.warnings(), ...keys.warnings())
  if (blocks.length === 0) model.warnings.push("No classes, interfaces or object types were found.")
  for (const r of references)
    if (linkable.has(r.target)) link(model, r, references, others)
    else model.warnings.push(`${r.owner}.${r.member.name} refers to ${r.target}, which is not in what you pasted.`)
  return model
}

interface Block extends TypeSource {
  decorators: string
  /** False for the helper types that stand beside marked entities. */
  isTable: boolean
}

/** Splits at the commas that are not inside angle brackets. */
const splitTypes = (text = "") => [...text.matchAll(/(?:[^<>,]|<(?:[^<>]|<[^<>]*>)*>)+/g)].map((m) => m[0].trim()).filter(Boolean)

/** These change a type that is named beside them. They are not classes that could be pasted. */
const UTILITY = /^(?:Omit|Pick|Partial|Required|Readonly|Record)$/

function findBlocks(text: string): Block[] {
  const found: (Omit<Block, "isTable"> & { defaults: (string | undefined)[] })[] = []
  for (const m of text.matchAll(
    /((?:@\w+\((?:[^()]|\([^()]*\))*\)\s*)*)(?:export\s+)?(?:default\s+)?(abstract\s+)?(?:class|interface|type)\s+(\w+)\s*(?:<((?:[^<>{;]|<[^<>]*>)*)>)?([^{;=]*)(?:=\s*)?\{/g,
  )) {
    const generics = splitTypes(m[4])
    // What a class `implements` gives it no properties, and `extends PartialType(User)` calls a function.
    const parents = /\bextends\b([^(]*)$/.exec(m[5].split(/\bimplements\b/)[0])?.[1]
    found.push({
      name: m[3],
      decorators: m[1],
      body: balanced(text, m.index + m[0].length - 1).body,
      generics: generics.map((g) => /^\w+/.exec(g)?.[0] ?? g),
      defaults: generics.map((g) => /=\s*([^>].*)$/.exec(g)?.[1]),
      bases: splitTypes(parents).flatMap((b) => {
        const [, name, args] = /^(?:\w+\.)*(\w+)\s*(?:<([\s\S]*)>)?$/.exec(b) ?? []
        return name && !UTILITY.test(name) ? [{ name, args: splitTypes(args) }] : []
      }),
      shared: Boolean(m[2]) || generics.length > 0 || isBaseName(m[3]),
    })
  }
  const schemas = new Set([...text.matchAll(/\bEntitySchema<\s*(\w+)/g)].map((m) => m[1]))
  const isEntity = (b: { name: string; decorators: string }) => /@(?:Child)?Entity\(/.test(b.decorators) || schemas.has(b.name)
  const decorated = found.some(isEntity)
  /** A relationship may lead to a class that was pasted without its `@Entity`. */
  const related = new Set([...text.matchAll(/@\w+To(?:One|Many)\([^=)]*\)?\s*=>\s*(\w+)/g)].map((m) => m[1]))
  return found.map((b) => ({
    ...b,
    isTable: !decorated || isEntity(b) || related.has(b.name),
    // Where tables are marked with `@Entity`, a class without it is not one.
    shared: decorated ? !isEntity(b) : b.shared,
    // `extends Base` may leave out type arguments that have a default.
    bases: b.bases.map((base) => {
      const parent = found.find((x) => x.name === base.name)
      return parent ? { ...base, args: parent.generics.map((g, i) => base.args[i] ?? parent.defaults[i] ?? g) } : base
    }),
  }))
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
    const property = /^(?:(?:public|private|protected|readonly|declare|override)\s+)*["']?(\w+)["']?\s*([?!])?\s*:\s*([^;,\n={]+(?:\{[^}]*\})?)/.exec(rest)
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

function link(model: RawModel, r: Reference, all: Reference[], others: RawEntity[]): void {
  const entity = (name: string) => [...model.entities, ...others].find((e) => e.name === name)
  const relation = r.member.decorators.find((d) => /To(One|Many)$/.test(d.name))
  const inverse = all.filter((o) => o.owner === r.target && o.target === r.owner && o !== r)
  const owner = entity(r.owner)!
  const join = r.member.decorators.find((d) => d.name === "JoinColumn")

  if (relation?.name === "ManyToMany" || (!relation && r.many && inverse.some((o) => o.many))) {
    if (!model.manyToMany.some(([a, b]) => (a === r.owner && b === r.target) || (a === r.target && b === r.owner))) model.manyToMany.push([r.owner, r.target])
    return
  }
  if (r.many) {
    if (inverse.some((o) => !o.many)) return // the other side stores the key
    const child = entity(r.target)!
    const column = child.attributes.find((a) => sameName(a.name, `${r.owner}Id`))
    model.links.push({ dependent: r.target, principal: r.owner, columns: column ? [column.name] : [], references: [], onDelete: "restrict", oneToOne: false })
    return
  }
  const partner = inverse.find((o) => !o.many)
  if (relation?.name === "OneToOne" && !join) return
  const existing = joinColumns(join?.args) ?? [owner.attributes.find((a) => sameName(a.name, `${r.member.name}Id`))?.name].filter((n) => n !== undefined)
  if (!relation && existing.length === 0 && partner && all.indexOf(partner) < all.indexOf(r)) return
  const optional = /nullable:\s*false/.test(relation?.args ?? "") ? false : r.member.optional || relation !== undefined
  const key = entity(r.target)?.attributes.filter((a) => a.isPrimaryKey) ?? []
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
