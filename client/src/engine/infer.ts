import { entityById, foreignKeysOf, isManyToMany, isUniqueSet, primaryKey, relationshipsUsing } from "./model"
import { human, plural, sameName, singular, stripId, words } from "./naming"
import { connect, markJunction } from "./relationshipOps"
import type { Attribute, Entity, ManyToManyRelationship, ProjectDoc } from "./types"

/** A relationship or a column that the names and types hint at. It is offered to the learner, never applied on its own. */
export interface Suggestion {
  /** Stable across edits, so a dismissed suggestion stays dismissed. */
  key: string
  kind: "foreign-key" | "junction" | "column" | "removal" | "fix"
  title: string
  reason: string
  confidence: "high" | "medium"
  /** Entities involved, for highlighting. */
  entityIds: string[]
  apply: (doc: ProjectDoc) => ProjectDoc
}

export function suggestRelationships(doc: ProjectDoc): Suggestion[] {
  return [...suggestForeignKeys(doc), ...suggestJunctions(doc)].filter((s) => !doc.dismissed.includes(s.key))
}

const entityNamed = (doc: ProjectDoc, name: string): Entity | undefined =>
  doc.entities.find((e) => sameName(e.name, name) || sameName(singular(e.name), name) || sameName(e.name, plural(name)))

/** `HeadTeacherId` → the entity called Teacher, when nothing matches the full name. */
function entityByLastWord(doc: ProjectDoc, name: string): Entity | undefined {
  const parts = words(name)
  return parts.length > 1 ? entityNamed(doc, parts[parts.length - 1]) : undefined
}

const SELF_ROLES = /^(parent|manager|supervisor|boss|reports ?to|reply ?to|mentor|leader)$/i

function findTarget(doc: ProjectDoc, owner: Entity, attribute: Attribute): { target: Entity; confidence: Suggestion["confidence"]; why: string } | null {
  const role = stripId(attribute.name)
  if (!role) return null
  const spoken = human(role)
  const exact = entityNamed(doc, role)
  if (exact && exact.id !== owner.id) return { target: exact, confidence: "high", why: `the name ${attribute.name} is “${exact.name}” plus “Id”` }
  if (exact) return attribute.isPrimaryKey ? null : { target: exact, confidence: "medium", why: `the name ${attribute.name} matches its own table` }
  if (SELF_ROLES.test(spoken)) return { target: owner, confidence: "medium", why: `“${spoken}” usually means another ${human(owner.name)} in the same table` }
  const loose = entityByLastWord(doc, role)
  return loose ? { target: loose, confidence: "medium", why: `the name ${attribute.name} ends with “${loose.name}”` } : null
}

function suggestForeignKeys(doc: ProjectDoc): Suggestion[] {
  return doc.entities.flatMap((owner) =>
    owner.attributes.flatMap((attribute): Suggestion[] => {
      if (relationshipsUsing(doc, owner.id, attribute.id).length > 0) return []
      const found = findTarget(doc, owner, attribute)
      if (!found) return []
      const { target, why } = found
      const key = primaryKey(target)
      if (key.length !== 1 || key[0].id === attribute.id) return []
      const sameType = key[0].type === attribute.type
      const oneToOne = isUniqueSet(owner, [attribute.id])
      const typeNote = sameType
        ? `, and its type matches ${target.name}.${key[0].name}`
        : `, although its type (${attribute.type}) differs from ${target.name}.${key[0].name} (${key[0].type})`
      return [
        {
          key: `fk:${owner.id}:${attribute.id}:${target.id}`,
          kind: "foreign-key",
          title: `${owner.name}.${attribute.name} → ${target.name}.${key[0].name}`,
          reason: `This looks like a foreign key: ${why}${typeNote}. ${oneToOne ? "Its values are unique, so this would be one-to-one." : `Many ${human(plural(owner.name))} could share one ${human(target.name)}, so this would be one-to-many.`}`,
          confidence: sameType ? found.confidence : "medium",
          entityIds: [target.id, owner.id],
          apply: (d) =>
            connect(d, {
              fromId: target.id,
              toId: owner.id,
              type: oneToOne ? "one-to-one" : "one-to-many",
              required: !attribute.nullable,
              onDelete: "restrict",
              columns: [{ fk: attribute.id, pk: key[0].id }],
            }).doc,
        },
      ]
    }),
  )
}

/** Tables with exactly two required links that hold little else, and are not yet described as a junction. */
function suggestJunctions(doc: ProjectDoc): Suggestion[] {
  return doc.entities.flatMap((entity): Suggestion[] => {
    if (doc.relationships.some((r) => isManyToMany(r) && r.junctionId === entity.id)) return []
    const pair = junctionPair(doc, entity)
    if (!pair) return []
    const [left, right] = pair.links
    const [a, b] = [entityById(doc, left.principalId)!, entityById(doc, right.principalId)!]
    return [
      {
        key: `junction:${entity.id}`,
        kind: "junction",
        title: `${a.name} ↔ ${b.name} through ${entity.name}`,
        reason: pair.certain
          ? `${entity.name}’s key is made of its two foreign keys, so each row links one ${human(a.name)} to one ${human(b.name)}. That is a junction table.`
          : `${entity.name} points to both ${a.name} and ${b.name}. If its main job is linking them, this is a many-to-many relationship.`,
        confidence: pair.certain ? "high" : "medium",
        entityIds: [a.id, entity.id, b.id],
        apply: (d) => markJunction(d, entity.id, left, right).doc,
      },
    ]
  })
}

/** `certain` when the key itself proves it: the two foreign keys together identify each row. */
export function junctionPair(doc: ProjectDoc, entity: Entity) {
  const links = foreignKeysOf(doc, entity.id).filter((r) => r.kind === "one-to-many" && r.principalId !== entity.id && r.columns.length > 0)
  if (links.length !== 2) return null
  const fkColumns = [...new Set(links.flatMap((r) => r.columns.map((c) => c.fk)))]
  const key = primaryKey(entity).map((a) => a.id)
  const certain = key.length === fkColumns.length && key.every((k) => fkColumns.includes(k))
  const extras = entity.attributes.filter((a) => !fkColumns.includes(a.id) && !a.isPrimaryKey).length
  const required = fkColumns.every((id) => !entity.attributes.find((a) => a.id === id)?.nullable)
  if (!certain && (!required || extras > 3)) return null
  return { links: [links[0], links[1]] as const, certain }
}

/** After an import: a key made of two foreign keys is proof, so those junctions are recorded without asking. */
export function applyCertainJunctions(doc: ProjectDoc): ProjectDoc {
  const next = doc.entities.reduce((d, entity) => {
    if (d.relationships.some((r) => isManyToMany(r) && r.junctionId === entity.id)) return d
    const pair = junctionPair(d, entity)
    return pair?.certain ? markJunction(d, entity.id, pair.links[0], pair.links[1]).doc : d
  }, doc)
  // The junction that a many-to-many was waiting for takes its place.
  const joined = next.relationships.filter(isManyToMany).filter((r) => r.junctionId)
  const isAnswered = (r: ManyToManyRelationship) =>
    !r.junctionId && joined.some((j) => [j.leftId, j.rightId].sort().join() === [r.leftId, r.rightId].sort().join())
  return { ...next, relationships: next.relationships.filter((r) => !isManyToMany(r) || !isAnswered(r)) }
}
