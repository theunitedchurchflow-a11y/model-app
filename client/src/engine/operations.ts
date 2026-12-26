import { moveFile } from "./folders"
import { entityById, foreignKeysOf, isForeignKey, isManyToMany, newId, primaryKey } from "./model"
import { sameName } from "./naming"
import type { Attribute, Cell, Entity, ProjectDoc, Relationship } from "./types"

/** Pure edits. Each takes a document and returns a new one; the original is never changed, which is what undo relies on. */

export const column = (name: string, type: Attribute["type"], options: Partial<Attribute> = {}): Attribute => ({
  id: newId(),
  name,
  type,
  isPrimaryKey: false,
  nullable: false,
  unique: false,
  ...options,
})

export const newEntity = (name: string, attributes?: Attribute[], description?: string): Entity => ({
  id: newId(),
  name,
  ...(description ? { description } : {}),
  attributes: attributes ?? [column("Id", "int", { isPrimaryKey: true })],
  uniqueGroups: [],
})

export function freeName(taken: string[], wanted: string): string {
  if (!taken.some((t) => sameName(t, wanted))) return wanted
  for (let n = 2; ; n++) if (!taken.some((t) => sameName(t, `${wanted}${n}`))) return `${wanted}${n}`
}

export const addEntity = (doc: ProjectDoc, entity: Entity, position?: { x: number; y: number }): ProjectDoc => ({
  ...doc,
  entities: [...doc.entities, entity],
  positions: position ? { ...doc.positions, [entity.id]: position } : doc.positions,
})

export const updateEntity = (doc: ProjectDoc, id: string, change: (e: Entity) => Entity): ProjectDoc => ({
  ...doc,
  entities: doc.entities.map((e) => (e.id === id ? change(e) : e)),
})

/** Removes a model and every relationship that needs it. Other models keep their columns, so nothing is lost silently. */
export function removeEntity(doc: ProjectDoc, id: string): ProjectDoc {
  const { [id]: _rows, ...records } = doc.records
  const { [id]: _position, ...positions } = doc.positions
  const gone = doc.relationships.filter((r) => (isForeignKey(r) ? r.principalId === id || r.dependentId === id : r.leftId === id || r.rightId === id))
  const next = moveFile(
    { ...doc, entities: doc.entities.filter((e) => e.id !== id), records, positions, collapsed: doc.collapsed.filter((c) => c !== id) },
    id,
    null,
  )
  return gone.reduce((d, r) => dropRelationship(d, r.id), next)
}

/** Deletes a relationship and repairs any many-to-many that was built on it. */
export function dropRelationship(doc: ProjectDoc, id: string): ProjectDoc {
  const relationships = doc.relationships
    .filter((r) => r.id !== id)
    .map((r): Relationship => {
      if (!isManyToMany(r) || (r.leftRelId !== id && r.rightRelId !== id)) return r
      return { ...r, leftRelId: r.leftRelId === id ? null : r.leftRelId, rightRelId: r.rightRelId === id ? null : r.rightRelId }
    })
    .map((r): Relationship =>
      isManyToMany(r) && !doc.entities.some((e) => e.id === r.junctionId) ? { ...r, junctionId: null, leftRelId: null, rightRelId: null } : r,
    )
  return { ...doc, relationships }
}

export function addAttribute(doc: ProjectDoc, entityId: string, attribute: Attribute): ProjectDoc {
  return updateEntity(doc, entityId, (e) => ({ ...e, attributes: [...e.attributes, attribute] }))
}

export function updateAttribute(doc: ProjectDoc, entityId: string, attributeId: string, patch: Partial<Attribute>): ProjectDoc {
  return updateEntity(doc, entityId, (e) => ({
    ...e,
    attributes: e.attributes.map((a) => {
      if (a.id !== attributeId) return a
      const next = { ...a, ...patch }
      // A primary key can never be empty, so the two settings are not allowed to contradict each other.
      if (next.isPrimaryKey) next.nullable = false
      if (next.type !== "string") delete next.length
      return next
    }),
  }))
}

/** The relationship that used the column stays, marked broken by validation, so the learner sees what they removed. */
export function removeAttribute(doc: ProjectDoc, entityId: string, attributeId: string): ProjectDoc {
  const next = updateEntity(doc, entityId, (e) => ({
    ...e,
    attributes: e.attributes.filter((a) => a.id !== attributeId),
    uniqueGroups: e.uniqueGroups.filter((g) => !g.includes(attributeId)),
  }))
  const rows = (doc.records[entityId] ?? []).map((row) => {
    const { [attributeId]: _removed, ...values } = row.values
    return { ...row, values }
  })
  return { ...next, records: { ...next.records, [entityId]: rows } }
}

export function moveAttribute(doc: ProjectDoc, entityId: string, attributeId: string, by: -1 | 1): ProjectDoc {
  return updateEntity(doc, entityId, (e) => {
    const from = e.attributes.findIndex((a) => a.id === attributeId)
    const to = from + by
    if (from < 0 || to < 0 || to >= e.attributes.length) return e
    const attributes = [...e.attributes]
    ;[attributes[from], attributes[to]] = [attributes[to], attributes[from]]
    return { ...e, attributes }
  })
}

export const setRows = (doc: ProjectDoc, entityId: string, rows: ProjectDoc["records"][string]): ProjectDoc => ({
  ...doc,
  records: { ...doc.records, [entityId]: rows },
})

export function setCell(doc: ProjectDoc, entityId: string, rowId: string, attributeId: string, value: Cell): ProjectDoc {
  return setRows(
    doc,
    entityId,
    (doc.records[entityId] ?? []).map((r) => (r.id === rowId ? { ...r, values: { ...r.values, [attributeId]: value } } : r)),
  )
}

export function duplicateEntity(doc: ProjectDoc, id: string): { doc: ProjectDoc; id: string } | null {
  const source = entityById(doc, id)
  if (!source) return null
  const ids = new Map(source.attributes.map((a) => [a.id, newId()]))
  const copy: Entity = {
    ...source,
    id: newId(),
    name: freeName(
      doc.entities.map((e) => e.name),
      `${source.name}Copy`,
    ),
    attributes: source.attributes.map((a) => ({ ...a, id: ids.get(a.id)! })),
    uniqueGroups: source.uniqueGroups.map((g) => g.map((a) => ids.get(a)!)),
  }
  const at = doc.positions[id] ?? { x: 0, y: 0 }
  return { doc: addEntity(doc, copy, { x: at.x + 40, y: at.y + 40 }), id: copy.id }
}

/** Columns that no key or relationship depends on. */
export const plainAttributes = (doc: ProjectDoc, entity: Entity): Attribute[] => {
  const used = new Set([...primaryKey(entity).map((a) => a.id), ...foreignKeysOf(doc, entity.id).flatMap((r) => r.columns.map((c) => c.fk))])
  return entity.attributes.filter((a) => !used.has(a.id))
}
