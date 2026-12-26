import { readClasses, readType, type ClassInfo, type CodeFile, type Method, type Param, type TypeRef } from "./csharp"

export interface EntityInfo {
  name: string
  properties: Map<string, string>
  /** Columns that the database can look up directly, by the first column of each index. */
  indexed: Set<string>
}

/** All classes of a project, and the questions that following a request needs answered. */
export interface CodeBase {
  classes: ClassInfo[]
  byName: (name: string) => ClassInfo | undefined
  /** The class behind an interface. */
  behind: (name: string) => ClassInfo | undefined
  /** A class and what it extends, with the types that stand for its type parameters. */
  lineage: (type: TypeRef) => { info: ClassInfo; types: Map<string, string> }[]
  entity: (name: string) => EntityInfo | undefined
  /** The model that a table property of the database context holds. */
  tableOf: (property: string) => string | undefined
  /** The name of the table that a model is stored in, as the database context calls it. */
  tableName: (entity: string) => string
  constant: (name: string) => string | undefined
}

const LISTED = /^(?:I?(?:ReadOnly)?(?:List|Collection)|IEnumerable|HashSet|ISet|IList)$/

/** What a property leads to: `ICollection<User>` holds many users. */
export function targetOf(type: string): { name: string; isMany: boolean } {
  const bare = type.replace(/\?$/, "")
  const { name, args } = readType(bare)
  if (bare.endsWith("[]") && bare !== "byte[]") return { name: bare.slice(0, -2), isMany: true }
  return LISTED.test(name) && args[0] ? { name: readType(args[0]).name, isMany: true } : { name, isMany: false }
}

export function readCodeBase(files: CodeFile[]): CodeBase {
  const classes = files.flatMap(readClasses)
  const named = new Map<string, ClassInfo[]>()
  for (const c of classes) named.set(c.name, [...(named.get(c.name) ?? []), c])
  const byName = (name: string) => {
    const all = named.get(name)
    // Two projects may each have a `Unit`. The fuller one is meant.
    return all && (all.length === 1 ? all[0] : all.reduce((a, b) => (b.properties.length + b.methods.length > a.properties.length + a.methods.length ? b : a)))
  }
  const users = new Map<string, ClassInfo>()
  for (const c of classes) if (c.kind !== "interface") for (const b of c.bases) if (!users.has(b.name)) users.set(b.name, c)
  const behind = (name: string) => {
    const own = byName(name.replace(/^I(?=[A-Z])/, ""))
    return own && own.kind !== "interface" && own.bases.some((b) => b.name === name) ? own : users.get(name)
  }
  const lineage = (type: TypeRef) => {
    const all: { info: ClassInfo; types: Map<string, string> }[] = []
    let next: TypeRef | undefined = type
    while (next && all.length < 8) {
      const info = byName(next.name)
      if (!info || all.some((a) => a.info === info)) break
      const args: string[] = next.args
      const types = new Map<string, string>(info.generics.map((g, i) => [g, args[i] ?? g]))
      all.push({ info, types })
      const base: TypeRef | undefined = info.bases.find((b) => byName(b.name) && byName(b.name)!.kind !== "interface")
      next = base && { name: base.name, args: base.args.map((a) => types.get(a) ?? a) }
    }
    return all
  }

  const tables = new Map<string, string>()
  for (const c of classes)
    for (const p of c.properties) {
      const t = readType(p.type)
      if (t.name === "DbSet" && t.args[0]) tables.set(p.name, readType(t.args[0]).name)
    }

  const indexes = new Map<string, Set<string>>()
  const addIndex = (name: string, column: string) => indexes.set(name, (indexes.get(name) ?? new Set()).add(column))
  const constants = new Map<string, string>()
  for (const { text } of files) {
    for (const m of text.matchAll(/\bconst\s+string\s+(\w+)\s*=\s*"([^"]*)"/g)) constants.set(m[1], m[2])
    if (!/\bHas(?:Index|AlternateKey|ForeignKey)\b/.test(text)) continue
    const owners = [...text.matchAll(/\bEntityTypeBuilder<\s*(?:\w+\.)*(\w+)\s*>|\.Entity<\s*(?:\w+\.)*(\w+)\s*>/g)]
    for (const m of text.matchAll(/\bHas(?:Index|AlternateKey)\(\s*\w+\s*=>\s*(?:new\s*\{\s*)?\w+\.(\w+)/g)) {
      const owner = owners.findLast((o) => o.index < m.index)
      const name = owner?.[1] ?? owner?.[2]
      if (name) addIndex(name, m[1])
    }
    // A foreign key gets an index by itself. It sits on the other table when the relationship starts at the list.
    for (const m of text.matchAll(
      /\bHas(One|Many)(?:<(\w+)>)?\((?:\s*\w+\s*=>\s*\w+!?\.(\w+))?[^;]*?\bHasForeignKey(?:<(\w+)>)?\(\s*\w+\s*=>\s*(?:new\s*\{\s*)?\w+\.(\w+)/g,
    )) {
      const owner = owners.findLast((o) => o.index < m.index)
      const own = owner?.[1] ?? owner?.[2]
      const type = byName(own ?? "")?.properties.find((p) => p.name === m[3])?.type
      const name = m[4] ?? (m[1] === "Many" ? (m[2] ?? (type && targetOf(type).name)) : own)
      if (name) addIndex(name, m[5])
    }
  }

  const entities = new Map<string, EntityInfo | undefined>()
  const entity = (name: string): EntityInfo | undefined => {
    if (entities.has(name)) return entities.get(name)
    const chain = lineage({ name, args: [] })
    const properties = new Map(chain.flatMap(({ info, types }) => info.properties.map((p) => [p.name, types.get(p.type) ?? p.type] as const)))
    const indexed = new Set(indexes.get(name))
    // Entity Framework adds an index to every foreign key by itself.
    for (const p of properties.keys()) if (p.endsWith("Id") && properties.has(p.slice(0, -2))) indexed.add(p)
    const info = chain.length > 0 ? { name, properties, indexed } : undefined
    entities.set(name, info)
    return info
  }
  const tableNames = new Map([...tables].map(([property, name]) => [name, property]))
  return {
    classes,
    byName,
    behind,
    lineage,
    entity,
    tableOf: (p) => tables.get(p),
    tableName: (e) => tableNames.get(e) ?? e,
    constant: (n) => constants.get(n),
  }
}

const isLambda = (text: string) => /^\(?\s*\w*\s*\)?\s*=>/.test(text)

/** How well a method takes these values. Negative when it cannot. */
function fits(params: Param[], args: string[]): number {
  const last = params.at(-1)
  if (args.length > params.length && !last?.isList) return -1
  let score = 0
  for (const [i, p] of params.entries()) {
    const arg = args[i]
    const named = args.some((a) => a.startsWith(`${p.name}:`))
    if (arg === undefined && !named) {
      if (p.fallback === undefined && !p.isList) return -1
      continue
    }
    if (arg === undefined) continue
    if (isLambda(arg) !== /\b(?:Expression|Func|Action)</.test(p.type)) {
      if (isLambda(arg)) return -1
      score -= 1
    } else score += 2
    if (p.type === "CancellationToken" && !/cancell|token|^ct$/i.test(arg)) return -1
    if (p.type === "bool" && /^(?:true|false)$/.test(arg)) score += 1
    else if (/^(?:true|false)$/.test(arg)) return -1
    if (/page/i.test(arg) === /page/i.test(p.name + p.type)) score += 1
  }
  return score - Math.abs(params.length - args.length) * 0.1
}

/** The method that a call reaches, looked for in the class and then in what it extends. */
export function findMethod(
  chain: { info: ClassInfo; types: Map<string, string> }[],
  name: string,
  args: string[],
): { method: Method; info: ClassInfo; types: Map<string, string> } | undefined {
  let best: { method: Method; info: ClassInfo; types: Map<string, string>; score: number } | undefined
  for (const { info, types } of chain)
    for (const method of info.methods) {
      if (method.name !== name || method.body === "") continue
      const score = fits(method.params, args)
      if (score > -1 && (!best || score > best.score)) best = { method, info, types, score }
    }
  return best
}
