import { attributeById, entityById, foreignKeysOf, isForeignKey, isManyToMany, isUniqueSet, newId, primaryKey, relationshipById, resolveColumns } from "./model"
import { inStyle, pascal, sameName, styleOf } from "./naming"
import { addAttribute, addEntity, column, dropRelationship, freeName, newEntity, updateAttribute, updateEntity } from "./operations"
import type { Attribute, ColumnPair, DataType, DeleteRule, Entity, ForeignKeyRelationship, ManyToManyRelationship, ProjectDoc, RelationshipType } from "./types"

export interface ConnectOptions {
  /** Read left to right: "Department one-to-many Employee". */
  fromId: string
  toId: string
  type: RelationshipType
  required: boolean
  onDelete: DeleteRule
  /** Existing columns to use as the foreign key. When absent they are created. */
  columns?: ColumnPair[]
  /** The part the principal plays, when it is not simply its name: `Manager` creates `ManagerId`. */
  role?: string
}

export interface ConnectResult {
  doc: ProjectDoc
  relationshipId: string
}

/** Creates a relationship, adding foreign key columns or a junction table when they are needed. */
export function connect(doc: ProjectDoc, o: ConnectOptions): ConnectResult {
  if (o.type === "many-to-many") return connectManyToMany(doc, o.fromId, o.toId)
  const fromIsPrincipal = o.type !== "many-to-one"
  const principalId = fromIsPrincipal ? o.fromId : o.toId
  const dependentId = fromIsPrincipal ? o.toId : o.fromId
  let next = doc
  let columns = o.columns
  if (!columns) ({ doc: next, columns } = createForeignKeyColumns(next, principalId, dependentId, { required: o.required, role: o.role }))
  else for (const c of columns) next = setNullable(next, dependentId, c.fk, !o.required)

  const relationship: ForeignKeyRelationship = {
    id: newId(),
    kind: o.type === "one-to-one" ? "one-to-one" : "one-to-many",
    principalId,
    dependentId,
    columns,
    onDelete: o.onDelete,
    perspective: fromIsPrincipal ? "principal" : "dependent",
  }
  next = { ...next, relationships: [...next.relationships, relationship] }
  return { doc: alignUniqueness(next, relationship.id), relationshipId: relationship.id }
}

/** Adds one column per primary key column of the principal, named after it. */
export function createForeignKeyColumns(
  doc: ProjectDoc,
  principalId: string,
  dependentId: string,
  o: { required: boolean; role?: string },
): { doc: ProjectDoc; columns: ColumnPair[] } {
  let next = ensurePrimaryKey(doc, principalId)
  const principal = entityById(next, principalId)!
  const columns: ColumnPair[] = []
  for (const pk of primaryKey(principal)) {
    const dependent = entityById(next, dependentId)!
    const prefix = o.role?.trim() || principal.name
    // `Department.Id` becomes `DepartmentId`; a key already called `DepartmentCode` keeps its name.
    const base = !o.role && pascal(pk.name).startsWith(pascal(principal.name)) ? pk.name : `${prefix} ${pk.name}`
    const name = freeName(
      dependent.attributes.map((a) => a.name),
      inStyle(base, styleOf(dependent)),
    )
    const fk = column(name, pk.type, { nullable: !o.required, ...(pk.length ? { length: pk.length } : {}) })
    next = addAttribute(next, dependentId, fk)
    columns.push({ fk: fk.id, pk: pk.id })
  }
  return { doc: next, columns }
}

export function ensurePrimaryKey(doc: ProjectDoc, entityId: string, type: DataType = "int"): ProjectDoc {
  const entity = entityById(doc, entityId)
  if (!entity || primaryKey(entity).length > 0) return doc
  const existing = entity.attributes.find((a) => sameName(a.name, "id") || sameName(a.name, `${entity.name}Id`))
  if (existing) return updateAttribute(doc, entityId, existing.id, { isPrimaryKey: true, nullable: false })
  const id = column(inStyle("Id", styleOf(entity)), type, { isPrimaryKey: true })
  return updateEntity(doc, entityId, (e) => ({ ...e, attributes: [id, ...e.attributes] }))
}

/** Builds the junction table: two foreign keys that together form its primary key. */
export function connectManyToMany(doc: ProjectDoc, leftId: string, rightId: string, existingId?: string): ConnectResult {
  let next = ensurePrimaryKey(ensurePrimaryKey(doc, leftId), rightId)
  const left = entityById(next, leftId)!
  const right = entityById(next, rightId)!
  const joined = left.id === right.id ? `${left.name}Link` : `${left.name}${pascal(right.name)}`
  const style = styleOf(left)
  const junction = newEntity(
    freeName(
      next.entities.map((e) => e.name),
      style === "snake" ? inStyle(`${left.name} ${left.id === right.id ? "link" : right.name}`, "snake") : joined,
    ),
    [],
  )
  const [a, b] = [next.positions[leftId], next.positions[rightId]]
  next = addEntity(next, junction, a && b ? { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + 260 } : undefined)
  const link = (principalId: string, role?: string) => {
    const made = createForeignKeyColumns(next, principalId, junction.id, { required: true, role })
    const relationship: ForeignKeyRelationship = {
      id: newId(),
      kind: "one-to-many",
      principalId,
      dependentId: junction.id,
      columns: made.columns,
      onDelete: "cascade",
      perspective: "principal",
    }
    next = { ...made.doc, relationships: [...made.doc.relationships, relationship] }
    return relationship
  }
  const leftRel = link(leftId, left.id === right.id ? `First ${left.name}` : undefined)
  const rightRel = link(rightId, left.id === right.id ? `Second ${right.name}` : undefined)
  for (const c of [...leftRel.columns, ...rightRel.columns]) next = updateAttribute(next, junction.id, c.fk, { isPrimaryKey: true })

  const manyToMany: ManyToManyRelationship = {
    id: existingId ?? newId(),
    kind: "many-to-many",
    leftId,
    rightId,
    junctionId: junction.id,
    leftRelId: leftRel.id,
    rightRelId: rightRel.id,
  }
  const relationships = existingId ? next.relationships.map((r) => (r.id === existingId ? manyToMany : r)) : [...next.relationships, manyToMany]
  return { doc: { ...next, relationships }, relationshipId: manyToMany.id }
}

/** Declares that an existing table joins two others. */
export function markJunction(doc: ProjectDoc, junctionId: string, leftRel: ForeignKeyRelationship, rightRel: ForeignKeyRelationship): ConnectResult {
  const relationship: ManyToManyRelationship = {
    id: newId(),
    kind: "many-to-many",
    leftId: leftRel.principalId,
    rightId: rightRel.principalId,
    junctionId,
    leftRelId: leftRel.id,
    rightRelId: rightRel.id,
  }
  return { doc: { ...doc, relationships: [...doc.relationships, relationship] }, relationshipId: relationship.id }
}

/** Makes the foreign key's uniqueness match the relationship type: unique means "one", not unique means "many". */
export function alignUniqueness(doc: ProjectDoc, relationshipId: string): ProjectDoc {
  const r = relationshipById(doc, relationshipId)
  const dependent = isForeignKey(r) ? entityById(doc, r.dependentId) : undefined
  if (!isForeignKey(r) || !dependent || r.columns.length === 0) return doc
  const ids = r.columns.map((c) => c.fk)
  const unique = isUniqueSet(dependent, ids)
  if (r.kind === "one-to-one" && !unique) {
    if (ids.length === 1) return updateAttribute(doc, dependent.id, ids[0], { unique: true })
    return updateEntity(doc, dependent.id, (e) => ({ ...e, uniqueGroups: [...e.uniqueGroups, ids] }))
  }
  if (r.kind === "one-to-many" && unique) {
    const cleared = updateEntity(doc, dependent.id, (e) => ({ ...e, uniqueGroups: e.uniqueGroups.filter((g) => !g.every((a) => ids.includes(a))) }))
    return ids.reduce((d, id) => updateAttribute(d, dependent.id, id, { unique: false }), cleared)
  }
  return doc
}

export const patchRelationship = (doc: ProjectDoc, id: string, patch: Partial<Omit<ForeignKeyRelationship, "id">>): ProjectDoc => ({
  ...doc,
  relationships: doc.relationships.map((r) => (r.id === id && isForeignKey(r) ? { ...r, ...patch } : r)),
})

export function changeType(doc: ProjectDoc, id: string, type: RelationshipType): ProjectDoc {
  const r = relationshipById(doc, id)
  if (!isForeignKey(r) || type === "many-to-many") return doc
  if (type === "one-to-one") return alignUniqueness(patchRelationship(doc, id, { kind: "one-to-one" }), id)
  return alignUniqueness(patchRelationship(doc, id, { kind: "one-to-many", perspective: type === "many-to-one" ? "dependent" : "principal" }), id)
}

const setNullable = (doc: ProjectDoc, entityId: string, attributeId: string, nullable: boolean): ProjectDoc => {
  const attribute = attributeById(entityById(doc, entityId), attributeId)
  return !attribute || attribute.isPrimaryKey ? doc : updateAttribute(doc, entityId, attributeId, { nullable })
}

/** "Required" is the foreign key's nullability. A rule that empties the key cannot survive making it required. */
export function setRequired(doc: ProjectDoc, id: string, required: boolean): ProjectDoc {
  const r = relationshipById(doc, id)
  if (!isForeignKey(r)) return doc
  const next = r.columns.reduce((d, c) => setNullable(d, r.dependentId, c.fk, !required), doc)
  return required && r.onDelete === "set-null" ? patchRelationship(next, id, { onDelete: "restrict" }) : next
}

export const swapManyToMany = (doc: ProjectDoc, id: string): ProjectDoc => ({
  ...doc,
  relationships: doc.relationships.map((r) =>
    r.id === id && isManyToMany(r) ? { ...r, leftId: r.rightId, rightId: r.leftId, leftRelId: r.rightRelId, rightRelId: r.leftRelId } : r,
  ),
})

/** Removes a relationship. Its foreign key columns go too when `withColumns` is set and nothing else uses them. */
export function disconnect(doc: ProjectDoc, id: string, withColumns: boolean): ProjectDoc {
  const r = relationshipById(doc, id)
  const next = dropRelationship(doc, id)
  if (!withColumns || !isForeignKey(r)) return next
  const dependent = entityById(next, r.dependentId)
  if (!dependent) return next
  const stillUsed = new Set(foreignKeysOf(next, dependent.id).flatMap((o) => o.columns.map((c) => c.fk)))
  const removable = r.columns.map((c) => c.fk).filter((fk) => !stillUsed.has(fk) && !attributeById(dependent, fk)?.isPrimaryKey)
  return updateEntity(next, dependent.id, (e) => ({
    ...e,
    attributes: e.attributes.filter((a) => !removable.includes(a.id)),
    uniqueGroups: e.uniqueGroups.filter((g) => !g.some((a) => removable.includes(a))),
  }))
}

/** Columns of `dependent` that could hold a foreign key to `principal`: same types, in key order. */
export function candidateColumns(principal: Entity, dependent: Entity): Attribute[] {
  const keyTypes = new Set(primaryKey(principal).map((a) => a.type))
  return dependent.attributes.filter((a) => keyTypes.has(a.type) && !(a.isPrimaryKey && principal.id === dependent.id))
}

export const isBroken = (doc: ProjectDoc, r: ForeignKeyRelationship): boolean => resolveColumns(doc, r) === null
