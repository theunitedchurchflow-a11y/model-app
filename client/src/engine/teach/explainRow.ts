import { linksOf, rowById, rowLabel, showCell, type RowRef } from "../linking"
import { attributeById, entityById, foreignKeys, isManyToMany, resolveColumns } from "../model"
import { human, plural } from "../naming"
import { runQuery } from "../query"
import type { ForeignKeyRelationship, ProjectDoc } from "../types"

export interface RowStory {
  relationshipId: string
  title: string
  /** `**bold**` and `` `code` `` are understood. */
  steps: string[]
  sql: string | null
}

const list = (items: string[]) => (items.length > 6 ? `${items.slice(0, 6).join(", ")} and ${items.length - 6} more` : items.join(", "))

/** How the database gets from this record to its relatives, one story per relationship. */
export function explainRow(doc: ProjectDoc, ref: RowRef, only?: Set<string>): RowStory[] {
  const entity = entityById(doc, ref.entityId)
  const row = rowById(doc, ref.entityId, ref.rowId)
  if (!entity || !row) return []
  const me = rowLabel(entity, row)
  const many = doc.relationships.filter(isManyToMany).filter((r) => r.junctionId && (r.leftId === entity.id || r.rightId === entity.id))
  // The junction is only a stop on the way, so a many-to-many replaces the story of its own first half.
  const covered = new Set(many.map((r) => (r.leftId === entity.id ? r.leftRelId : r.rightRelId)))
  const direct = foreignKeys(doc).filter((r) => !covered.has(r.id) && (!only || only.has(r.id)))

  return [
    ...direct.flatMap((r) => [
      ...(r.dependentId === entity.id ? [upward(doc, r, ref, me)] : []),
      ...(r.principalId === entity.id ? [downward(doc, r, ref, me)] : []),
    ]),
    ...many.filter((r) => !only || (r.leftRelId !== null && only.has(r.leftRelId))).map((r) => across(doc, r.id, ref, me)),
  ].filter((s): s is RowStory => s !== null)
}

/** From a child to its parent. */
function upward(doc: ProjectDoc, r: ForeignKeyRelationship, ref: RowRef, me: string): RowStory | null {
  const resolved = resolveColumns(doc, r)
  if (!resolved) return null
  const { principal, dependent, pairs } = resolved
  const row = rowById(doc, ref.entityId, ref.rowId)!
  const fk = pairs.map((p) => `\`${p.fk.name}\` = **${showCell(row.values[p.fk.id])}**`).join(" and ")
  const link = linksOf(doc, r).find((l) => l.dependentRowId === ref.rowId)
  const empty = pairs.some((p) => row.values[p.fk.id] === null || row.values[p.fk.id] === undefined)
  const sql = runQuery(doc, { relationshipId: r.id, kind: "related", rowId: ref.rowId, swapped: r.perspective === "principal" })?.statements[0]?.sql ?? null
  const steps = empty
    ? [`${me} has ${fk}.`, `NULL means “no value”, so this ${human(dependent.name)} is not linked to any ${human(principal.name)}.`]
    : [
        `${me} has ${fk}.`,
        `The database looks in ${principal.name} for the row whose ${pairs.map((p) => `\`${p.pk.name}\``).join(" and ")} is the same.`,
        link
          ? `It finds **${rowLabel(principal, rowById(doc, principal.id, link.principalRowId))}**.`
          : `**No such row exists.** A real database would never have accepted this record.`,
      ]
  return { relationshipId: r.id, title: `Its ${human(principal.name)}`, steps, sql: empty ? null : sql }
}

/** From a parent to its children. */
function downward(doc: ProjectDoc, r: ForeignKeyRelationship, ref: RowRef, me: string): RowStory | null {
  const resolved = resolveColumns(doc, r)
  if (!resolved) return null
  const { dependent, pairs } = resolved
  const row = rowById(doc, ref.entityId, ref.rowId)!
  const found = linksOf(doc, r).filter((l) => l.principalRowId === ref.rowId)
  const names = found.map((l) => rowLabel(dependent, rowById(doc, dependent.id, l.dependentRowId)))
  const word = r.kind === "one-to-one" ? human(dependent.name) : human(plural(dependent.name))
  return {
    relationshipId: r.id,
    title: `Its ${word}`,
    steps: [
      `${me} has ${pairs.map((p) => `\`${p.pk.name}\` = **${showCell(row.values[p.pk.id])}**`).join(" and ")}.`,
      `The database looks in ${dependent.name} for rows whose ${pairs.map((p) => `\`${p.fk.name}\``).join(" and ")} holds the same value.`,
      names.length === 0 ? `It finds none, so ${me} has no ${word} yet.` : `It finds ${names.length}: **${list(names)}**.`,
    ],
    sql: runQuery(doc, { relationshipId: r.id, kind: "related", rowId: ref.rowId, swapped: r.perspective === "dependent" })?.statements[0]?.sql ?? null,
  }
}

/** Through a junction table to the other side. */
function across(doc: ProjectDoc, id: string, ref: RowRef, me: string): RowStory | null {
  const r = doc.relationships.find((x) => x.id === id)
  if (!isManyToMany(r)) return null
  const fromLeft = r.leftId === ref.entityId
  const near = foreignKeys(doc).find((x) => x.id === (fromLeft ? r.leftRelId : r.rightRelId))
  const far = foreignKeys(doc).find((x) => x.id === (fromLeft ? r.rightRelId : r.leftRelId))
  const junction = entityById(doc, r.junctionId)
  const other = far && entityById(doc, far.principalId)
  if (!near || !far || !junction || !other) return null
  const hops = linksOf(doc, near).filter((l) => l.principalRowId === ref.rowId)
  const ends = linksOf(doc, far).filter((l) => hops.some((h) => h.dependentRowId === l.dependentRowId))
  const names = ends.map((l) => rowLabel(other, rowById(doc, other.id, l.principalRowId)))
  const columns = (x: ForeignKeyRelationship) => x.columns.map((c) => `\`${attributeById(junction, c.fk)?.name}\``).join(" and ")
  return {
    relationshipId: r.id,
    title: `Its ${human(plural(other.name))}, through ${junction.name}`,
    steps: [
      `First hop: look in **${junction.name}** for rows whose ${columns(near)} points to ${me}. There ${hops.length === 1 ? "is 1" : `are ${hops.length}`}.`,
      `Second hop: each of those rows also has ${columns(far)}, which names one ${human(other.name)}.`,
      names.length === 0 ? `Nothing is linked yet.` : `That leads to **${list(names)}**.`,
    ],
    sql: runQuery(doc, { relationshipId: r.id, kind: "related", rowId: ref.rowId, swapped: !fromLeft })?.statements[0]?.sql ?? null,
  }
}
