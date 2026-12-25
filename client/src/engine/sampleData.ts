import { attributeById, dependencyOrder, foreignKeysOf, isJunction, isUniqueSet, newId, primaryKey, resolveColumns } from "./model"
import { between, pick, seeded, shuffled, type Random } from "./random"
import { readableUuid, sampleValue } from "./sampleValues"
import type { Cell, Entity, ForeignKeyRelationship, ProjectDoc, SampleRow } from "./types"

/** Fills every table with believable rows whose foreign keys are valid. Parents are filled before children. */
export function generateRecords(doc: ProjectDoc, seed = 7): ProjectDoc {
  const { order } = dependencyOrder(doc)
  const records: ProjectDoc["records"] = {}
  order.forEach((entity, index) => {
    const random = seeded(seed * 7919 + index * 104729)
    records[entity.id] = rowsFor(withSpareParents(doc, entity, records), entity, rowCount(doc, entity, records, random), random)
  })
  return { ...doc, records }
}

/** Keeps the last parent childless, so that INNER and LEFT JOIN give visibly different results. */
function withSpareParents(doc: ProjectDoc, entity: Entity, records: ProjectDoc["records"]): ProjectDoc {
  const parents = foreignKeysOf(doc, entity.id).filter((r) => r.kind === "one-to-many" && r.principalId !== entity.id)
  const trimmed = Object.fromEntries(
    parents.map((r) => [r.principalId, records[r.principalId] ?? []]).map(([id, rows]) => [id, rows.length > 2 ? rows.slice(0, -1) : rows]),
  )
  return { ...doc, records: { ...records, ...trimmed } }
}

function rowCount(doc: ProjectDoc, entity: Entity, records: ProjectDoc["records"], random: Random): number {
  const parents = foreignKeysOf(doc, entity.id).filter((r) => r.principalId !== entity.id)
  if (parents.length === 0) return between(random, 3, 4) + (foreignKeysOf(doc, entity.id).length > 0 ? 3 : 0)
  const smallest = Math.min(...parents.filter((r) => r.kind === "one-to-one").map((r) => records[r.principalId]?.length ?? 0))
  if (Number.isFinite(smallest)) return Math.max(1, smallest - 1) // one parent stays without a partner, which is worth seeing
  return isJunction(doc, entity.id) ? between(random, 6, 7) : between(random, 5, 7)
}

function rowsFor(doc: ProjectDoc, entity: Entity, count: number, random: Random): SampleRow[] {
  const rows: SampleRow[] = []
  for (let i = 0; i < count; i++) {
    const row = makeRow({ ...doc, records: { ...doc.records, [entity.id]: rows } }, entity, random)
    if (row) rows.push(row)
  }
  return rows
}

/** One more row that fits the existing data, or null when no valid combination of foreign keys is left. */
export function makeRow(doc: ProjectDoc, entity: Entity, random: Random = seeded(Date.now())): SampleRow | null {
  const existing = doc.records[entity.id] ?? []
  const fks = foreignKeysOf(doc, entity.id).filter((r) => resolveColumns(doc, r))
  for (let attempt = 0; attempt < 40; attempt++) {
    const linked = linkValues(doc, entity, fks, existing, random, attempt)
    if (!linked) return null
    const values: Record<string, Cell> = { ...linked }
    for (const a of entity.attributes) {
      if (a.id in values) continue
      values[a.id] = a.isPrimaryKey || a.unique ? nextUnique(doc, entity, a.id, existing, random) : sampleValue(entity, a, existing.length, random)
    }
    if (!clashes(entity, values, existing)) return { id: newId(), values }
  }
  return null
}

/** Chooses a parent for every foreign key. Columns shared by two foreign keys keep one value that suits both. */
function linkValues(
  doc: ProjectDoc,
  entity: Entity,
  fks: ForeignKeyRelationship[],
  existing: SampleRow[],
  random: Random,
  attempt: number,
): Record<string, Cell> | null {
  const values: Record<string, Cell> = {}
  for (const r of fks) {
    const { pairs } = resolveColumns(doc, r)!
    const self = r.principalId === entity.id
    const optional = pairs.some((p) => p.fk.nullable)
    const parents = (self ? existing : (doc.records[r.principalId] ?? [])).filter((parent) =>
      pairs.every((p) => !(p.fk.id in values) || values[p.fk.id] === parent.values[p.pk.id]),
    )
    const free = isUniqueSet(
      entity,
      pairs.map((p) => p.fk.id),
    )
      ? parents.filter((parent) => !existing.some((row) => pairs.every((p) => row.values[p.fk.id] === parent.values[p.pk.id])))
      : parents
    // The first parent is the one people click first, so it always gets children.
    const toFirst = !self && attempt === 0 && (existing.length === 0 || (existing.length === 2 && r === fks[0]))
    const leaveEmpty = !toFirst && optional && (self ? existing.length === 0 : random() < 0.18)
    if (free.length === 0 || leaveEmpty) {
      if (!optional) return null
      for (const p of pairs) if (p.fk.nullable && !(p.fk.id in values)) values[p.fk.id] = null
      continue
    }
    // A hierarchy reads best when most rows hang from the first few.
    const parent = toFirst ? free[0] : self ? free[Math.floor(random() ** 1.6 * free.length)] : attempt > 20 ? shuffled(random, free)[0] : pick(random, free)
    for (const p of pairs) values[p.fk.id] = parent.values[p.pk.id] ?? null
  }
  return values
}

function nextUnique(doc: ProjectDoc, entity: Entity, attributeId: string, existing: SampleRow[], random: Random): Cell {
  const a = attributeById(entity, attributeId)!
  if (a.type === "int" || a.type === "bigint") return Math.max(0, ...existing.map((r) => Number(r.values[a.id]) || 0)) + 1
  const taken = new Set(existing.map((r) => r.values[a.id]))
  for (let i = existing.length; ; i++) {
    const value = a.type === "uuid" ? readableUuid(doc.entities.indexOf(entity), i) : sampleValue(entity, { ...a, nullable: false, unique: true }, i, random)
    if (!taken.has(value)) return value
    if (i > existing.length + 50) return `${String(value)}-${i}`
  }
}

function clashes(entity: Entity, values: Record<string, Cell>, existing: SampleRow[]): boolean {
  const keys = [primaryKey(entity).map((a) => a.id), ...entity.uniqueGroups, ...entity.attributes.filter((a) => a.unique).map((a) => [a.id])].filter(
    (k) => k.length > 0,
  )
  return keys.some((key) => key.every((id) => values[id] !== null) && existing.some((row) => key.every((id) => row.values[id] === values[id])))
}
