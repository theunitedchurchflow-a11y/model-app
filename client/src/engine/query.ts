import { entityById, isForeignKey, isManyToMany, primaryKey, relationshipById, resolveColumns } from "./model"
import { camel, human, plural } from "./naming"
import { roleOf } from "./navigation"
import { rowById, rowLabel, showCell } from "./linking"
import { ident, literal } from "./sqlText"
import type { Attribute, Cell, Entity, ProjectDoc, SampleRow } from "./types"

export type JoinType = "inner" | "left" | "right"
export type QueryKind = JoinType | "related" | "eager"

export interface QuerySpec {
  relationshipId: string
  kind: QueryKind
  /** Start from the other side. */
  swapped?: boolean
  /** For `related`: the record whose relatives are wanted. */
  rowId?: string
}

/** One table in the FROM clause, and how it is joined to an earlier one. */
interface Source {
  entity: Entity
  alias: string
  on?: { with: string; pairs: { left: Attribute; right: Attribute }[] }
}

export interface MatchedColumns {
  from: string
  to: string
}

export interface ResultColumn {
  key: string
  table: string
  name: string
}

export interface ResultRow {
  cells: Record<string, Cell>
  /** Source row per alias; null where the join found nothing. */
  sources: Record<string, string | null>
}

export interface QueryResult {
  statements: { sql: string; note: string }[]
  tables: { alias: string; entity: Entity; role: string }[]
  matches: MatchedColumns[]
  columns: ResultColumn[]
  rows: ResultRow[]
  /** Rows that appear in no result, per alias. They are what tells the join types apart. */
  unmatched: Record<string, string[]>
  steps: string[]
  /** For eager loading: each starting record with its relatives grouped under it. */
  groups?: { label: string; items: string[] }[]
}

/** Builds the SQL for a relationship and runs the same join over the sample data. */
export function runQuery(doc: ProjectDoc, spec: QuerySpec): QueryResult | null {
  const sources = sourcesFor(doc, spec)
  if (!sources) return null
  const join: JoinType = spec.kind === "related" ? "inner" : spec.kind === "eager" ? "left" : spec.kind
  const start = sources[0]
  const target = sources[sources.length - 1]
  const row = spec.kind === "related" ? (rowById(doc, start.entity.id, spec.rowId ?? "") ?? doc.records[start.entity.id]?.[0]) : undefined
  if (spec.kind === "related" && !row) return null

  const tuples = joinRows(doc, sources, join, row)
  const shown = spec.kind === "related" ? [target] : sources.length === 3 ? [start, target] : sources
  const columns = shown.flatMap((s) => s.entity.attributes.map((a): ResultColumn => ({ key: `${s.alias}.${a.id}`, table: s.entity.name, name: a.name })))
  const rows = tuples.map((t): ResultRow => ({
    cells: Object.fromEntries(shown.flatMap((s) => s.entity.attributes.map((a) => [`${s.alias}.${a.id}`, t[s.alias]?.values[a.id] ?? null]))),
    sources: Object.fromEntries(sources.map((s) => [s.alias, t[s.alias]?.id ?? null])),
  }))
  const used = (alias: string) => new Set(rows.map((r) => r.sources[alias]))
  const unmatched = Object.fromEntries(sources.map((s) => [s.alias, (doc.records[s.entity.id] ?? []).map((r) => r.id).filter((id) => !used(s.alias).has(id))]))

  return {
    statements: statementsFor(doc, sources, spec.kind, join, row),
    tables: sources.map((s, i) => ({
      alias: s.alias,
      entity: s.entity,
      role: i === 0 ? "Starts here" : sources.length === 3 && i === 1 ? "Junction table" : "Joined",
    })),
    matches: sources.flatMap((s) =>
      s.on ? s.on.pairs.map((p) => ({ from: `${entityOf(sources, s.on!.with).name}.${p.left.name}`, to: `${s.entity.name}.${p.right.name}` })) : [],
    ),
    columns,
    rows,
    unmatched,
    steps: stepsFor(sources, spec.kind, join, rows, row),
    ...(spec.kind === "eager" ? { groups: groupRows(doc, start, target, tuples) } : {}),
  }
}

const entityOf = (sources: Source[], alias: string) => sources.find((s) => s.alias === alias)!.entity

function sourcesFor(doc: ProjectDoc, spec: QuerySpec): Source[] | null {
  const r = relationshipById(doc, spec.relationshipId)
  let aliases = aliasMaker()
  let aliasFor = 0
  if (isForeignKey(r)) {
    const resolved = resolveColumns(doc, r)
    if (!resolved) return null
    const { principal, dependent, pairs } = resolved
    const fromPrincipal = (r.perspective === "principal") !== Boolean(spec.swapped)
    const [first, second] = fromPrincipal ? [principal, dependent] : [dependent, principal]
    // Joined to itself, a table needs names that say which part each copy plays.
    if (principal.id === dependent.id) aliases = (e) => (aliasFor++ === (fromPrincipal ? 0 : 1) ? camel(roleOf(doc, r) ?? "related") : e.name[0].toLowerCase())
    const a = aliases(first)
    return [
      { entity: first, alias: a },
      {
        entity: second,
        alias: aliases(second),
        on: { with: a, pairs: pairs.map((p) => (fromPrincipal ? { left: p.pk, right: p.fk } : { left: p.fk, right: p.pk })) },
      },
    ]
  }
  if (!isManyToMany(r)) return null
  const junction = entityById(doc, r.junctionId)
  const halves = (spec.swapped ? [r.rightRelId, r.leftRelId] : [r.leftRelId, r.rightRelId]).map((id) => relationshipById(doc, id))
  const [near, far] = halves.map((h) => (isForeignKey(h) ? resolveColumns(doc, h) : null))
  if (!junction || !near || !far) return null
  const a = aliases(near.principal)
  const j = aliases(junction)
  return [
    { entity: near.principal, alias: a },
    { entity: junction, alias: j, on: { with: a, pairs: near.pairs.map((p) => ({ left: p.pk, right: p.fk })) } },
    { entity: far.principal, alias: aliases(far.principal), on: { with: j, pairs: far.pairs.map((p) => ({ left: p.fk, right: p.pk })) } },
  ]
}

/** `Department` → `d`; a second table with the same initial becomes `d2`. */
function aliasMaker() {
  const taken = new Set(["as", "is", "in", "on", "or", "by", "to", "do", "if"])
  return (entity: Entity): string => {
    const initials = (entity.name.match(/[A-Z]/g)?.join("") || entity.name[0] || "t").toLowerCase().replace(/[^a-z]/g, "t")
    let alias = initials
    for (let n = 2; taken.has(alias); n++) alias = `${initials}${n}`
    taken.add(alias)
    return alias
  }
}

type Tuple = Record<string, SampleRow | null>

function joinRows(doc: ProjectDoc, sources: Source[], join: JoinType, only?: SampleRow): Tuple[] {
  const first = sources[0]
  let tuples: Tuple[] = (only ? [only] : (doc.records[first.entity.id] ?? [])).map((row) => ({ [first.alias]: row }))
  for (const source of sources.slice(1)) {
    const candidates = doc.records[source.entity.id] ?? []
    const matchedIds = new Set<string>()
    const next = tuples.flatMap((tuple): Tuple[] => {
      const base = tuple[source.on!.with]
      // NULL never equals anything in SQL, not even another NULL.
      const hits = candidates.filter(
        (c) => base && source.on!.pairs.every((p) => base.values[p.left.id] != null && base.values[p.left.id] === c.values[p.right.id]),
      )
      hits.forEach((h) => matchedIds.add(h.id))
      if (hits.length > 0) return hits.map((h) => ({ ...tuple, [source.alias]: h }))
      return join === "left" ? [{ ...tuple, [source.alias]: null }] : []
    })
    const extra =
      join === "right"
        ? candidates
            .filter((c) => !matchedIds.has(c.id))
            .map((c): Tuple => ({ ...Object.fromEntries(Object.keys(tuples[0] ?? { [first.alias]: null }).map((k) => [k, null])), [source.alias]: c }))
        : []
    tuples = [...next, ...extra]
  }
  return tuples
}

const JOIN_SQL: Record<JoinType, string> = { inner: "INNER JOIN", left: "LEFT JOIN", right: "RIGHT JOIN" }

const col = (alias: string, a: Attribute) => `${alias}.${ident(a.name)}`
const onClause = (s: Source) => s.on!.pairs.map((p) => `${col(s.on!.with, p.left)} = ${col(s.alias, p.right)}`).join(" AND ")
const orderBy = (s: Source) =>
  primaryKey(s.entity).length > 0
    ? `\nORDER BY ${primaryKey(s.entity)
        .map((a) => col(s.alias, a))
        .join(", ")}`
    : ""

function selectList(sources: Source[]): string {
  const names = sources.flatMap((s) => s.entity.attributes.map((a) => a.name.toLowerCase()))
  return sources
    .flatMap((s) =>
      s.entity.attributes.map((a) => {
        const repeated = names.filter((n) => n === a.name.toLowerCase()).length > 1
        const sameTable = sources.filter((o) => o.entity.id === s.entity.id).length > 1
        return `  ${col(s.alias, a)}${repeated ? ` AS ${ident(sameTable ? `${s.alias}_${a.name}` : `${s.entity.name}${a.name}`)}` : ""}`
      }),
    )
    .join(",\n")
}

function statementsFor(doc: ProjectDoc, sources: Source[], kind: QueryKind, join: JoinType, row?: SampleRow): QueryResult["statements"] {
  const [start, ...rest] = sources
  const target = sources[sources.length - 1]
  const from = `FROM ${ident(start.entity.name)} AS ${start.alias}`
  const joins = rest.map((s) => `${JOIN_SQL[join]} ${ident(s.entity.name)} AS ${s.alias}\n  ON ${onClause(s)}`).join("\n")

  if (kind === "related")
    return [{ sql: relatedSql(sources, row!), note: `Finds the ${human(plural(target.entity.name))} linked to ${rowLabel(start.entity, row)}.` }]
  if (kind !== "eager") {
    const shown = sources.length === 3 ? [start, target] : sources
    return [{ sql: `SELECT\n${selectList(shown)}\n${from}\n${joins}${orderBy(start)};`, note: "Both tables come back in one result." }]
  }
  const link = rest[0]
  const keys = (doc.records[start.entity.id] ?? [])
    .map((r) => literal(r.values[link.on!.pairs[0].left.id]))
    .filter((v, i, all) => v !== "NULL" && all.indexOf(v) === i)
  const single = link.on!.pairs.length === 1
  const second =
    rest.length === 1
      ? `SELECT ${link.alias}.*\nFROM ${ident(link.entity.name)} AS ${link.alias}`
      : `SELECT ${col(link.alias, link.on!.pairs[0].right)}, ${target.alias}.*\nFROM ${ident(link.entity.name)} AS ${link.alias}\nINNER JOIN ${ident(target.entity.name)} AS ${target.alias}\n  ON ${onClause(target)}`
  return [
    { sql: `SELECT ${start.alias}.*\n${from}${orderBy(start)};`, note: `First, load every ${human(start.entity.name)}.` },
    {
      sql: single
        ? `${second}\nWHERE ${col(link.alias, link.on!.pairs[0].right)} IN (${keys.join(", ") || "NULL"});`
        : `${second}\nINNER JOIN ${ident(start.entity.name)} AS ${start.alias}\n  ON ${onClause(link)};`,
      note: `Then load all of their ${human(plural(target.entity.name))} together. It takes two queries however many ${human(plural(start.entity.name))} there are.`,
    },
  ]
}

function relatedSql(sources: Source[], row: SampleRow): string {
  const [start, link, far] = sources
  const target = far ?? link
  const where = link.on!.pairs.map((p) => {
    const value = row.values[p.left.id]
    return value === null || value === undefined
      ? `${col(link.alias, p.right)} IS NULL -- ${start.entity.name}.${p.left.name} is empty, so nothing is linked`
      : `${col(link.alias, p.right)} = ${literal(value)}`
  })
  const joinFar = far ? `\nINNER JOIN ${ident(link.entity.name)} AS ${link.alias}\n  ON ${onClause(far)}` : ""
  return `SELECT ${target.alias}.*\nFROM ${ident(target.entity.name)} AS ${target.alias}${joinFar}\nWHERE ${where.join("\n  AND ")};`
}

function stepsFor(sources: Source[], kind: QueryKind, join: JoinType, rows: ResultRow[], row?: SampleRow): string[] {
  const [start, link] = sources
  const target = sources[sources.length - 1]
  const [A, B] = [start.entity.name, target.entity.name]
  const pair = link.on!.pairs.map((p) => `${A}.${p.left.name} = ${link.entity.name}.${p.right.name}`).join(" and ")
  const many = human(plural(A))
  const result = `The result has ${rows.length} ${rows.length === 1 ? "row" : "rows"}.`
  if (kind === "related") {
    const key = link.on!.pairs.map((p) => `${p.left.name} = ${showCell(row!.values[p.left.id])}`).join(" and ")
    return [
      `Start with ${rowLabel(start.entity, row)}, whose ${key}.`,
      ...(sources.length === 3
        ? [
            `Find the rows of ${link.entity.name} that hold that value in ${link.on!.pairs.map((p) => p.right.name).join(" + ")}.`,
            `Each of those rows names one ${human(B)}. Follow it to ${B}.`,
          ]
        : [`Look in ${B} for rows whose ${link.on!.pairs.map((p) => p.right.name).join(" + ")} holds the same value.`]),
      `${rows.length === 0 ? `No ${human(B)} matches.` : result}`,
    ]
  }
  const outer =
    join === "inner"
      ? `Rows without a match on either side are left out.`
      : join === "left"
        ? `Every ${human(A)} stays, even without a match. Its ${B} columns are then NULL.`
        : `Every ${human(B)} stays, even without a match. Its ${A} columns are then NULL.`
  if (kind === "eager")
    return [
      `Load all ${many}.`,
      `Collect their keys and load every related ${human(B)} in one more query.`,
      `The ORM matches them in memory and puts each ${human(B)} under its ${human(A)}.`,
    ]
  return [
    `Take each row of ${A}.`,
    `Compare it with ${link.entity.name}: keep the pairs where ${pair}.`,
    ...(sources.length === 3 ? [`Follow each ${link.entity.name} row to the ${human(B)} it names.`] : []),
    outer,
    result,
  ]
}

function groupRows(doc: ProjectDoc, start: Source, target: Source, tuples: Tuple[]) {
  return (doc.records[start.entity.id] ?? []).map((row) => ({
    label: rowLabel(start.entity, row),
    items: tuples.filter((t) => t[start.alias]?.id === row.id && t[target.alias]).map((t) => rowLabel(target.entity, t[target.alias]!)),
  }))
}
