import type { Attribute, Entity, ForeignKeyRelationship, ManyToManyRelationship, ProjectDoc, Relationship, RelationshipType } from "./types"

export const newId = (): string => crypto.randomUUID()

export const entityById = (doc: ProjectDoc, id: string | null | undefined): Entity | undefined => doc.entities.find((e) => e.id === id)
export const relationshipById = (doc: ProjectDoc, id: string | null | undefined): Relationship | undefined => doc.relationships.find((r) => r.id === id)
export const attributeById = (entity: Entity | undefined, id: string): Attribute | undefined => entity?.attributes.find((a) => a.id === id)

export const isForeignKey = (r: Relationship | undefined): r is ForeignKeyRelationship => r !== undefined && r.kind !== "many-to-many"
export const isManyToMany = (r: Relationship | undefined): r is ManyToManyRelationship => r?.kind === "many-to-many"

export const primaryKey = (entity: Entity | undefined): Attribute[] => entity?.attributes.filter((a) => a.isPrimaryKey) ?? []
export const foreignKeys = (doc: ProjectDoc): ForeignKeyRelationship[] => doc.relationships.filter(isForeignKey)
export const foreignKeysOf = (doc: ProjectDoc, entityId: string): ForeignKeyRelationship[] => foreignKeys(doc).filter((r) => r.dependentId === entityId)

/** Relationships whose foreign key includes this column. A column may take part in more than one. */
export const relationshipsUsing = (doc: ProjectDoc, entityId: string, attributeId: string): ForeignKeyRelationship[] =>
  foreignKeysOf(doc, entityId).filter((r) => r.columns.some((c) => c.fk === attributeId))

export interface ResolvedPair {
  fk: Attribute
  pk: Attribute
}

/** The relationship's column pairs, or null when any part of it no longer exists. */
export function resolveColumns(doc: ProjectDoc, r: ForeignKeyRelationship): { principal: Entity; dependent: Entity; pairs: ResolvedPair[] } | null {
  const principal = entityById(doc, r.principalId)
  const dependent = entityById(doc, r.dependentId)
  if (!principal || !dependent || r.columns.length === 0) return null
  const pairs: ResolvedPair[] = []
  for (const c of r.columns) {
    const fk = attributeById(dependent, c.fk)
    const pk = attributeById(principal, c.pk)
    if (!fk || !pk) return null
    pairs.push({ fk, pk })
  }
  return { principal, dependent, pairs }
}

export type Resolved = NonNullable<ReturnType<typeof resolveColumns>>

/** Required when no part of the foreign key may be empty. */
export function isRequired(doc: ProjectDoc, r: ForeignKeyRelationship): boolean {
  const resolved = resolveColumns(doc, r)
  return resolved !== null && resolved.pairs.every((p) => !p.fk.nullable)
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))
const subset = (a: string[], b: string[]) => a.length > 0 && a.every((x) => b.includes(x))

/** True when the database guarantees that no two rows share a value for these columns. */
export function isUniqueSet(entity: Entity, columns: string[]): boolean {
  const pk = primaryKey(entity).map((a) => a.id)
  return subset(pk, columns) || columns.some((c) => attributeById(entity, c)?.unique) || entity.uniqueGroups.some((g) => subset(g, columns))
}

/** True when exactly these columns are a key that a foreign key may reference. */
export function isReferenceableKey(entity: Entity, columns: string[]): boolean {
  const pk = primaryKey(entity).map((a) => a.id)
  return (
    sameSet(pk, columns) || (columns.length === 1 && attributeById(entity, columns[0])?.unique === true) || entity.uniqueGroups.some((g) => sameSet(g, columns))
  )
}

export const fkIsUnique = (doc: ProjectDoc, r: ForeignKeyRelationship): boolean => {
  const dependent = entityById(doc, r.dependentId)
  return (
    dependent !== undefined &&
    r.columns.length > 0 &&
    isUniqueSet(
      dependent,
      r.columns.map((c) => c.fk),
    )
  )
}

export const isSelfReference = (r: Relationship): boolean => (isForeignKey(r) ? r.principalId === r.dependentId : r.leftId === r.rightId)

/** The entity joins two others and exists mainly for that. */
export const isJunction = (doc: ProjectDoc, entityId: string): boolean => doc.relationships.some((r) => isManyToMany(r) && r.junctionId === entityId)

/** The type as read from the chosen side: a one-to-many seen from the "many" side is many-to-one. */
export function relationshipType(r: Relationship): RelationshipType {
  if (r.kind === "one-to-many" && r.perspective === "dependent") return "many-to-one"
  return r.kind
}

export const TYPE_LABEL: Record<RelationshipType, string> = {
  "one-to-one": "One-to-One",
  "one-to-many": "One-to-Many",
  "many-to-one": "Many-to-One",
  "many-to-many": "Many-to-Many",
}
export const TYPE_SHORT: Record<RelationshipType, string> = { "one-to-one": "1:1", "one-to-many": "1:N", "many-to-one": "N:1", "many-to-many": "N:N" }

/** The two ends in reading order. */
export function ends(doc: ProjectDoc, r: Relationship): { from?: Entity; to?: Entity } {
  if (!isForeignKey(r)) return { from: entityById(doc, r.leftId), to: entityById(doc, r.rightId) }
  const [from, to] = r.perspective === "principal" ? [r.principalId, r.dependentId] : [r.dependentId, r.principalId]
  return { from: entityById(doc, from), to: entityById(doc, to) }
}

/** The tables that take part. A junction goes between the two that it joins. */
export const entityIdsOf = (r: Relationship): string[] =>
  [...new Set(isManyToMany(r) ? [r.leftId, r.junctionId, r.rightId] : [r.principalId, r.dependentId])].filter((id) => id !== null)

export function titleOf(doc: ProjectDoc, r: Relationship): string {
  const { from, to } = ends(doc, r)
  return `${from?.name ?? "Deleted model"} → ${to?.name ?? "Deleted model"}`
}

/** Column names of a relationship's foreign key, for labels and explanations. */
export const fkNames = (doc: ProjectDoc, r: ForeignKeyRelationship): string => {
  const dependent = entityById(doc, r.dependentId)
  return r.columns.map((c) => attributeById(dependent, c.fk)?.name ?? "missing column").join(" + ")
}

/** Entities ordered so that every table comes after the tables it references. Cycles are broken where needed. */
export function dependencyOrder(doc: ProjectDoc): { order: Entity[]; deferred: ForeignKeyRelationship[] } {
  const fks = foreignKeys(doc).filter((r) => r.principalId !== r.dependentId && resolveColumns(doc, r))
  const remaining = new Map(doc.entities.map((e) => [e.id, e]))
  const order: Entity[] = []
  const deferred: ForeignKeyRelationship[] = []
  const waitingOn = (id: string) => fks.filter((r) => r.dependentId === id && remaining.has(r.principalId) && !deferred.includes(r))
  while (remaining.size > 0) {
    let next = [...remaining.values()].find((e) => waitingOn(e.id).length === 0)
    if (!next) {
      // Every table left waits on another: a cycle. Prefer to defer an optional link, which can be filled in later.
      next = [...remaining.values()].sort(
        (a, b) => waitingOn(a.id).filter((r) => isRequired(doc, r)).length - waitingOn(b.id).filter((r) => isRequired(doc, r)).length,
      )[0]
      deferred.push(...waitingOn(next.id))
    }
    order.push(next)
    remaining.delete(next.id)
  }
  return { order, deferred }
}
