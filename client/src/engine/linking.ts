import { attributeById, entityById, foreignKeys, isManyToMany, primaryKey, relationshipById, resolveColumns } from "./model"
import type { Attribute, Cell, Entity, ForeignKeyRelationship, ProjectDoc, SampleRow } from "./types"

/** One matched foreign key: this row of the dependent points to that row of the principal. */
export interface Link {
  relationshipId: string
  dependentId: string
  dependentRowId: string
  principalId: string
  principalRowId: string
  fkIds: string[]
  pkIds: string[]
}

export interface RowRef {
  entityId: string
  rowId: string
}

export const rowKey = (entityId: string, rowId: string): string => `${entityId}/${rowId}`

export const showCell = (value: Cell | undefined): string => (value === null || value === undefined ? "NULL" : String(value))

export function linksOf(doc: ProjectDoc, r: ForeignKeyRelationship): Link[] {
  const resolved = resolveColumns(doc, r)
  if (!resolved) return []
  const { principal, dependent, pairs } = resolved
  const byKey = new Map((doc.records[principal.id] ?? []).map((row) => [JSON.stringify(pairs.map((p) => row.values[p.pk.id] ?? null)), row]))
  return (doc.records[dependent.id] ?? []).flatMap((row) => {
    const key = pairs.map((p) => row.values[p.fk.id] ?? null)
    const parent = key.includes(null) ? undefined : byKey.get(JSON.stringify(key))
    if (!parent) return []
    return [
      {
        relationshipId: r.id,
        dependentId: dependent.id,
        dependentRowId: row.id,
        principalId: principal.id,
        principalRowId: parent.id,
        fkIds: pairs.map((p) => p.fk.id),
        pkIds: pairs.map((p) => p.pk.id),
      },
    ]
  })
}

export interface Trace {
  links: Link[]
  rows: Set<string>
}

/**
 * Everything one step away from a row, in the relationships given. A junction row is not a destination in itself,
 * so links continue through it to the record on the other side.
 */
export function traceRow(doc: ProjectDoc, start: RowRef, relationshipIds?: Set<string>): Trace {
  const all = foreignKeys(doc)
    .filter((r) => !relationshipIds || relationshipIds.has(r.id))
    .flatMap((r) => linksOf(doc, r))
  const direct = all.filter(
    (l) => (l.dependentId === start.entityId && l.dependentRowId === start.rowId) || (l.principalId === start.entityId && l.principalRowId === start.rowId),
  )
  const through = doc.relationships.filter(isManyToMany).flatMap((m) =>
    direct
      .filter(
        (l) => l.dependentId === m.junctionId && l.principalRowId === start.rowId && (l.relationshipId === m.leftRelId || l.relationshipId === m.rightRelId),
      )
      .flatMap((l) => {
        const other = l.relationshipId === m.leftRelId ? m.rightRelId : m.leftRelId
        return all.filter((o) => o.relationshipId === other && o.dependentRowId === l.dependentRowId)
      }),
  )
  const links = [...new Map([...direct, ...through].map((l) => [`${l.relationshipId}:${l.dependentRowId}`, l])).values()]
  const rows = new Set([
    rowKey(start.entityId, start.rowId),
    ...links.flatMap((l) => [rowKey(l.dependentId, l.dependentRowId), rowKey(l.principalId, l.principalRowId)]),
  ])
  return { links, rows }
}

/** Foreign key relationships behind the one selected: itself, or both halves of a many-to-many. */
export function physicalIds(doc: ProjectDoc, relationshipId: string): string[] {
  const r = relationshipById(doc, relationshipId)
  if (!r) return []
  return isManyToMany(r) ? [r.leftRelId, r.rightRelId].filter((id): id is string => id !== null) : [r.id]
}

const LABEL_COLUMN = /^(name|title|full_?name|label|subject|email|user_?name)$/i

/** The column people would use to talk about a row. */
export const labelAttribute = (entity: Entity): Attribute | undefined =>
  entity.attributes.find((a) => LABEL_COLUMN.test(a.name)) ?? entity.attributes.find((a) => /name|title/i.test(a.name) && a.type === "string")

export function rowLabel(entity: Entity, row: SampleRow | undefined): string {
  if (!row) return "a missing row"
  const label = labelAttribute(entity)
  const value = label ? row.values[label.id] : null
  if (value !== null && value !== undefined && value !== "") return String(value)
  return `${entity.name} ${primaryKey(entity)
    .map((a) => showCell(row.values[a.id]))
    .join(", ")}`
}

export const rowById = (doc: ProjectDoc, entityId: string, rowId: string): SampleRow | undefined => doc.records[entityId]?.find((r) => r.id === rowId)

/** `DepartmentId = 1`, for a given row. */
export function keyText(doc: ProjectDoc, entityId: string, rowId: string, attributeIds: string[]): string {
  const entity = entityById(doc, entityId)
  const row = rowById(doc, entityId, rowId)
  return attributeIds.map((id) => `${attributeById(entity, id)?.name ?? "?"} = ${showCell(row?.values[id])}`).join(" and ")
}
