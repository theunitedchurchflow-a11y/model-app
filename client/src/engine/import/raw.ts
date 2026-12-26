import { moveFile } from "../folders"
import { applyCertainJunctions } from "../infer"
import { entityById, foreignKeysOf, isForeignKey, isManyToMany, newId, primaryKey, relationshipById } from "../model"
import { camel, pascal, sameName, singular } from "../naming"
import { addAttribute, column, dropRelationship, freeName, removeEntity } from "../operations"
import type { Suggestion } from "../infer"
import { candidateColumns, changeType, connect, ensurePrimaryKey, patchRelationship } from "../relationshipOps"
import type { Attribute, ColumnPair, DataType, DeleteRule, Entity, ProjectDoc } from "../types"
import { columnNamed, updateModel, type ModelUpdate } from "./update"

/** What every parser produces. Turning it into a model happens once, here, whatever the source language. */
export interface RawEntity {
  name: string
  description?: string
  attributes: Attribute[]
  /** Where the file that declares it was, when the source came from files. */
  folder?: string
  /** Groups of column names. */
  uniqueGroups: string[][]
  /** Properties that are in the code but could not be read. */
  unread?: string[]
  /** A class it inherits from that was not pasted, and that may hold more columns. */
  missingBase?: string
  /** A junction table that no class stands for, and the models it joins. */
  joins?: [string, string]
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
  /** Written down in the source instead of worked out from names, so it corrects what the project has. */
  stated?: boolean
}

export interface RawModel {
  entities: RawEntity[]
  links: RawLink[]
  /** Pairs that each hold a list of the other. */
  manyToMany: [string, string][]
  /** Columns of a type that is not in the source. They are only columns if that type is an enum. */
  unsure?: { type: string; entity: string; column: Attribute }[]
  /** The source states everything about a column, so what it leaves out is not there. */
  exact?: boolean
  /** Classes that are stored inside other models and have no table. */
  embedded?: string[]
  warnings: string[]
}

export interface ImportResult {
  doc: ProjectDoc
  /** Links and columns the source hints at but does not prove. The learner confirms them. */
  questions: Suggestion[]
  /** Models that were changed instead of added, because the project has them already. */
  updated: ModelUpdate[]
  warnings: string[]
}

/** Collects the columns that could not be read, and says so once for each type instead of once for each column. */
export function skippedColumns() {
  const byType = new Map<string, string[]>()
  const required = (type: string) => type.replace(/\?$|\s*\|\s*(?:null|undefined)\b/g, "")
  return {
    /** `Money?` counts as `Money`. */
    add(type: string, column: string): void {
      byType.set(required(type), [...(byType.get(required(type)) ?? []), column])
    },
    warnings: (): string[] =>
      [...byType].map(([type, columns]) => {
        if (columns.length === 1) return `${columns[0]} has the type ${type}, which is not a column or a known model, so it was skipped.`
        const rest = columns.length - 3
        const who = new Intl.ListFormat("en").format(rest > 0 ? [...columns.slice(0, 3), `${rest} more`] : columns)
        return `${who} have the type ${type}, which is not a column or a known model, so they were skipped.${/^[A-Z]\w*$/.test(type) ? ` If ${type} is a class or an enum, add its file too.` : ""}`
      }),
  }
}

export const rawColumn = (name: string, type: DataType, o: Partial<Attribute> = {}): Attribute => column(name, type, o)

const findEntity = (doc: ProjectDoc, name: string) =>
  doc.entities.find((e) => e.name === name) ?? doc.entities.find((e) => sameName(e.name, name) || sameName(e.name, singular(name)))
const findColumn = (entity: Entity, name: string) => columnNamed(entity.attributes, name)

/** With `update`, a model that `base` already has is corrected. Without it, a second one is added under a free name. */
export function buildDoc(source: RawModel, base: ProjectDoc, update = false): ImportResult {
  const raw = update ? withoutKnownJunctions(source, base) : source
  const warnings = [...raw.warnings]
  const questions: Suggestion[] = []
  const updated: ModelUpdate[] = []
  let doc: ProjectDoc = { ...base, entities: [...base.entities] }
  const noTable = update ? base.entities.filter((e) => raw.embedded?.includes(e.name)) : []
  if (noTable.length > 0) questions.push(askToRemoveModels(noTable))
  /** The model that each imported one became, in the same order. */
  const ids: string[] = []

  for (const r of raw.entities) {
    const found = update ? (base.entities.find((e) => e.name === r.name) ?? base.entities.find((e) => sameName(e.name, r.name))) : undefined
    if (found && !ids.includes(found.id)) {
      const result = updateModel(doc, found, r, raw)
      doc = result.doc
      updated.push(result.update)
      questions.push(...result.questions)
      if (r.folder && !doc.folders?.[found.id]) doc = moveFile(doc, found.id, r.folder)
      ids.push(found.id)
      continue
    }
    const name = freeName(
      doc.entities.map((e) => e.name),
      r.name,
    )
    if (name !== r.name) warnings.push(`${r.name} already exists, so the imported model was named ${name}.`)
    const entity: Entity = {
      id: newId(),
      name,
      ...(r.description ? { description: r.description } : {}),
      attributes: r.attributes.map((a) => ({ ...a, nullable: a.isPrimaryKey ? false : a.nullable })),
      uniqueGroups: [],
    }
    entity.uniqueGroups = r.uniqueGroups
      .map((g) => g.flatMap((n) => findColumn(entity, n)?.id ?? []))
      .filter((g, i) => g.length === r.uniqueGroups[i].length && g.length > 1)
    doc = { ...doc, entities: [...doc.entities, entity] }
    ids.push(entity.id)
    if (r.folder) doc = moveFile(doc, entity.id, r.folder)
  }

  // Names inside the imported text mean the imported models, even when the project already had one with that name.
  const imported = { ...doc, entities: ids.map((id) => entityById(doc, id)!) }
  const originalName = new Map(raw.entities.map((r, i) => [r.name, imported.entities[i]]))
  const resolve = (name: string) => originalName.get(name) ?? findEntity(imported, name) ?? findEntity(doc, name)

  for (const type of new Set(raw.unsure?.map((u) => u.type))) {
    const columns = raw.unsure!.flatMap((u) => {
      const entity = u.type === type ? originalName.get(u.entity) : undefined
      // The project already has the column, so the answer is known.
      return entity && !findColumn(entity, u.column.name) ? [{ entity, column: u.column }] : []
    })
    if (columns.length === 0) continue
    const names = columns.map((c) => `${c.entity.name}.${c.column.name}`)
    const shown = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names
    questions.push({
      key: `import:type:${type}`,
      kind: "column",
      title: `${type} is an enum`,
      reason: `Keeps ${new Intl.ListFormat("en").format(shown)} as text. Leave this off if ${type} is a class, and add its file instead.`,
      confidence: "medium",
      entityIds: [...new Set(columns.map((c) => c.entity.id))],
      apply: (d) => columns.reduce((next, c) => addAttribute(next, c.entity.id, c.column), d),
    })
  }

  for (const link of raw.links) {
    const found = { dependent: resolve(link.dependent), principal: resolve(link.principal) }
    if (!found.dependent || !found.principal) {
      warnings.push(`${link.dependent} refers to ${link.principal}, which is not in what you pasted. That relationship was skipped.`)
      continue
    }
    const dependent = doc.entities.find((e) => e.id === found.dependent!.id)!
    const principal = doc.entities.find((e) => e.id === found.principal!.id)!
    const columns = pairColumns(link, dependent, principal)
    const stored = update ? alreadyLinked(doc, dependent.id, principal.id, columns) : null
    if (stored?.isSame) {
      const type = link.oneToOne ? "one-to-one" : "one-to-many"
      // A class alone does not show that its partner has only one of it, so only SQL can turn one-to-one into one-to-many.
      const known = stored.id ? relationshipById(doc, stored.id) : undefined
      if (!isForeignKey(known)) continue
      if ((link.oneToOne || raw.exact || link.stated) && known.kind !== type) doc = changeType(doc, known.id, type)
      if (link.stated && known.onDelete !== link.onDelete) {
        doc = patchRelationship(doc, known.id, { onDelete: link.onDelete })
        const change = deleteChange[link.onDelete](principal.name)
        const mine = updated.find((u) => u.id === dependent.id)
        if (mine) mine.changes.push(change)
        else updated.push({ id: dependent.id, name: dependent.name, changes: [change] })
      }
      continue
    }
    if (stored?.id) doc = dropRelationship(doc, stored.id)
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
  return { doc, questions, updated, warnings }
}

const deleteChange: Record<DeleteRule, (principal: string) => string> = {
  cascade: (p) => `is deleted together with its ${p}`,
  restrict: (p) => `blocks deleting a ${p} that it uses`,
  "set-null": (p) => `stays without a ${p} when that is deleted`,
}

/** The project may join two models through a table with another name. That one stays, and a second one is not added. */
function withoutKnownJunctions(raw: RawModel, base: ProjectDoc): RawModel {
  const isJoined = ([a, b]: [string, string]) =>
    base.relationships.some((r) => {
      if (!isManyToMany(r) || !r.junctionId) return false
      const [left, right] = [entityById(base, r.leftId)?.name, entityById(base, r.rightId)?.name]
      return (left === a && right === b) || (left === b && right === a)
    })
  const known = new Set(raw.entities.filter((e) => e.joins && !base.entities.some((o) => sameName(o.name, e.name)) && isJoined(e.joins)).map((e) => e.name))
  return known.size === 0 ? raw : { ...raw, entities: raw.entities.filter((e) => !known.has(e.name)), links: raw.links.filter((l) => !known.has(l.dependent)) }
}

const askToRemoveModels = (models: Entity[]): Suggestion => ({
  key: `import:embedded:${models.map((m) => m.id).join()}`,
  kind: "removal",
  title: models.length === 1 ? `Remove the model ${models[0].name}` : `Remove ${models.length} models that are not tables`,
  reason: `Your configuration stores ${new Intl.ListFormat("en").format(models.map((m) => m.name))} inside the models that use ${models.length === 1 ? "it" : "them"}.`,
  confidence: "high",
  entityIds: models.map((m) => m.id),
  apply: (d) => models.reduce((next, m) => removeEntity(next, m.id), d),
})

/**
 * How the project stores a relationship that the code mentions. When the code names no column, any relationship between the two is it.
 * When it does, the same column pointing to another model is one to replace.
 */
function alreadyLinked(doc: ProjectDoc, dependentId: string, principalId: string, columns: ColumnPair[] | null): { isSame: boolean; id?: string } | null {
  if (!columns) {
    const pair = [dependentId, principalId]
    const known = doc.relationships.some((r) => {
      const [a, b] = isForeignKey(r) ? [r.dependentId, r.principalId] : [r.leftId, r.rightId]
      return pair.includes(a) && pair.includes(b) && (a !== b || dependentId === principalId)
    })
    return known ? { isSame: true } : null
  }
  const holder = foreignKeysOf(doc, dependentId).find((r) => r.columns.length === columns.length && r.columns.every((c) => columns.some((n) => n.fk === c.fk)))
  return holder ? { isSame: holder.principalId === principalId, id: holder.id } : null
}

function pairColumns(link: RawLink, dependent: Entity, principal: Entity): ColumnPair[] | null {
  if (link.columns.length === 0) return null
  const targets = link.references.length > 0 ? link.references.map((n) => findColumn(principal, n)) : primaryKey(principal)
  if (targets.length !== link.columns.length) return null
  const pairs = link.columns.map((name, i) => ({ fk: findColumn(dependent, name)?.id, pk: targets[i]?.id }))
  return pairs.every((p): p is ColumnPair => p.fk !== undefined && p.pk !== undefined) ? pairs : null
}

/** The source says two models are related, but not which columns link them. */
function askAboutColumn(link: RawLink, dependent: Entity, principal: Entity): Suggestion {
  const guess = candidateColumns(principal, dependent).find((a) => sameName(a.name, `${principal.name} Id`))
  const type = link.oneToOne ? ("one-to-one" as const) : ("one-to-many" as const)
  const about = {
    key: `import:${dependent.id}:${principal.id}:${link.columns.join()}`,
    kind: "foreign-key" as const,
    title: `${dependent.name} → ${principal.name}`,
    confidence: "medium" as const,
    entityIds: [principal.id, dependent.id],
  }
  // The column is there. What is missing is the key it should point to.
  const held = link.columns.length === 1 && primaryKey(principal).length === 0 ? findColumn(dependent, link.columns[0]) : undefined
  if (held)
    return {
      ...about,
      reason: `${dependent.name}.${held.name} points to ${principal.name}, but no key was found in ${principal.name}. Accepting gives it one.`,
      apply: (d) => {
        const keyed = ensurePrimaryKey(d, principal.id, held.type)
        const pk = primaryKey(entityById(keyed, principal.id)!)[0].id
        return connect(keyed, {
          fromId: principal.id,
          toId: dependent.id,
          type,
          required: !held.nullable,
          onDelete: link.onDelete,
          columns: [{ fk: held.id, pk }],
        }).doc
      },
    }
  return {
    ...about,
    reason: guess
      ? `Your models mention this relationship without naming its foreign key. ${dependent.name}.${guess.name} looks like the right column.`
      : `Your models mention this relationship, but ${dependent.name} has no column to store it. Accepting adds ${pascal(principal.name)}Id to ${dependent.name}.`,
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
