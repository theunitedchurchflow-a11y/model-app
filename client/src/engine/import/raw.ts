import { applyCertainJunctions } from "../infer"
import { newId, primaryKey } from "../model"
import { camel, pascal, sameName, singular } from "../naming"
import { column, freeName } from "../operations"
import type { Suggestion } from "../infer"
import { candidateColumns, connect } from "../relationshipOps"
import type { Attribute, ColumnPair, DataType, DeleteRule, Entity, ProjectDoc } from "../types"

/** What every parser produces. Turning it into a model happens once, here, whatever the source language. */
export interface RawEntity {
  name: string
  attributes: Attribute[]
  /** Groups of column names. */
  uniqueGroups: string[][]
}

export interface RawLink {
  /** Holds the foreign key. */
  dependent: string
  principal: string
  /** Column names; when empty the source describes a relationship without saying which column stores it. */
  columns: string[]
  /** Referenced column names; empty means the primary key. */
  references: string[]
  onDelete: DeleteRule
  oneToOne: boolean
}

export interface RawModel {
  entities: RawEntity[]
  links: RawLink[]
  /** Pairs that each hold a list of the other. */
  manyToMany: [string, string][]
  warnings: string[]
}

export interface ImportResult {
  doc: ProjectDoc
  /** Links the source hints at but does not prove. The learner confirms them. */
  questions: Suggestion[]
  warnings: string[]
}

export const rawColumn = (name: string, type: DataType, o: Partial<Attribute> = {}): Attribute => column(name, type, o)

const findEntity = (doc: ProjectDoc, name: string) =>
  doc.entities.find((e) => e.name === name) ?? doc.entities.find((e) => sameName(e.name, name) || sameName(e.name, singular(name)))
const findColumn = (entity: Entity, name: string) => entity.attributes.find((a) => a.name === name) ?? entity.attributes.find((a) => sameName(a.name, name))

export function buildDoc(raw: RawModel, base: ProjectDoc): ImportResult {
  const warnings = [...raw.warnings]
  const questions: Suggestion[] = []
  let doc: ProjectDoc = { ...base, entities: [...base.entities] }

  for (const r of raw.entities) {
    const name = freeName(
      doc.entities.map((e) => e.name),
      r.name,
    )
    if (name !== r.name) warnings.push(`${r.name} already exists, so the imported model was named ${name}.`)
    const entity: Entity = {
      id: newId(),
      name,
      attributes: r.attributes.map((a) => ({ ...a, nullable: a.isPrimaryKey ? false : a.nullable })),
      uniqueGroups: [],
    }
    entity.uniqueGroups = r.uniqueGroups
      .map((g) => g.flatMap((n) => findColumn(entity, n)?.id ?? []))
      .filter((g, i) => g.length === r.uniqueGroups[i].length && g.length > 1)
    doc.entities.push(entity)
  }

  // Names inside the imported text mean the imported models, even when the project already had one with that name.
  const imported = { ...doc, entities: doc.entities.slice(base.entities.length) }
  const originalName = new Map(raw.entities.map((r, i) => [r.name, imported.entities[i]]))
  const resolve = (name: string) => originalName.get(name) ?? findEntity(imported, name) ?? findEntity(doc, name)

  for (const link of raw.links) {
    const found = { dependent: resolve(link.dependent), principal: resolve(link.principal) }
    if (!found.dependent || !found.principal) {
      warnings.push(`${link.dependent} refers to ${link.principal}, which is not in what you pasted. That relationship was skipped.`)
      continue
    }
    const dependent = doc.entities.find((e) => e.id === found.dependent!.id)!
    const principal = doc.entities.find((e) => e.id === found.principal!.id)!
    const columns = pairColumns(link, dependent, principal)
    if (!columns) {
      questions.push(askAboutColumn(link, dependent, principal))
      continue
    }
    const required = columns.every((c) => !dependent.attributes.find((a) => a.id === c.fk)?.nullable)
    doc = connect(doc, {
      fromId: principal.id,
      toId: dependent.id,
      type: link.oneToOne ? "one-to-one" : "one-to-many",
      required,
      onDelete: link.onDelete,
      columns,
    }).doc
  }

  doc = applyCertainJunctions(doc)
  for (const [a, b] of raw.manyToMany) {
    const [left, right] = [resolve(a), resolve(b)]
    if (!left || !right) continue
    const known = doc.relationships.some(
      (r) => r.kind === "many-to-many" && [r.leftId, r.rightId].includes(left.id) && [r.leftId, r.rightId].includes(right.id),
    )
    // Recorded without a junction table on purpose: validation then explains why one is needed and offers to add it.
    if (!known)
      doc = {
        ...doc,
        relationships: [
          ...doc.relationships,
          { id: newId(), kind: "many-to-many", leftId: left.id, rightId: right.id, junctionId: null, leftRelId: null, rightRelId: null },
        ],
      }
  }
  return { doc, questions, warnings }
}

function pairColumns(link: RawLink, dependent: Entity, principal: Entity): ColumnPair[] | null {
  if (link.columns.length === 0) return null
  const targets = link.references.length > 0 ? link.references.map((n) => findColumn(principal, n)) : primaryKey(principal)
  if (targets.length !== link.columns.length) return null
  const pairs = link.columns.map((name, i) => ({ fk: findColumn(dependent, name)?.id, pk: targets[i]?.id }))
  return pairs.every((p): p is ColumnPair => p.fk !== undefined && p.pk !== undefined) ? pairs : null
}

/** The source says two models are related but names no foreign key column. */
function askAboutColumn(link: RawLink, dependent: Entity, principal: Entity): Suggestion {
  const guess = candidateColumns(principal, dependent).find((a) => sameName(a.name, `${principal.name} Id`))
  const type = link.oneToOne ? ("one-to-one" as const) : ("one-to-many" as const)
  return {
    key: `import:${dependent.id}:${principal.id}:${link.columns.join()}`,
    kind: "foreign-key",
    title: `${dependent.name} → ${principal.name}`,
    reason: guess
      ? `Your models mention this relationship without naming its foreign key. ${dependent.name}.${guess.name} looks like the right column.`
      : `Your models mention this relationship, but ${dependent.name} has no column to store it. Accepting adds ${pascal(principal.name)}Id to ${dependent.name}.`,
    confidence: "medium",
    entityIds: [principal.id, dependent.id],
    apply: (d) =>
      connect(d, {
        fromId: principal.id,
        toId: dependent.id,
        type,
        required: guess ? !guess.nullable : false,
        onDelete: link.onDelete,
        ...(guess ? { columns: [{ fk: guess.id, pk: primaryKey(principal)[0].id }] } : {}),
      }).doc,
  }
}

/** When nothing marks a key, `Id` or `DepartmentId` inside Department is one by convention. */
export function markConventionalKey(entity: RawEntity): RawEntity {
  if (entity.attributes.some((a) => a.isPrimaryKey)) return entity
  const key =
    entity.attributes.find((a) => sameName(a.name, "id") || a.name === "_id") ??
    entity.attributes.find((a) => sameName(a.name, `${camel(singular(entity.name))}Id`))
  return key ? { ...entity, attributes: entity.attributes.map((a) => (a === key ? { ...a, isPrimaryKey: true, nullable: false } : a)) } : entity
}
