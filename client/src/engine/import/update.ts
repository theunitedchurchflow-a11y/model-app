import type { Suggestion } from "../infer"
import { foreignKeys, foreignKeysOf, newId, titleOf } from "../model"
import { sameName } from "../naming"
import { dropRelationship, removeAttribute, updateEntity } from "../operations"
import type { Attribute, Entity, ProjectDoc } from "../types"
import type { RawEntity, RawModel } from "./raw"

/** A model that the project already had, and what the pasted code changes about it. */
export interface ModelUpdate {
  id: string
  name: string
  /** Empty when the code says the same as the project. */
  changes: string[]
}

export const columnNamed = (columns: Attribute[], name: string): Attribute | undefined =>
  columns.find((a) => a.name === name) ?? columns.find((a) => sameName(a.name, name))

/**
 * Makes a model say what its code says. Its id and those of its columns stay, and with them its relationships, rows and place.
 * A column that the code leaves out goes, unless something suggests that it is still needed: then it comes back as a question.
 */
export function updateModel(
  doc: ProjectDoc,
  entity: Entity,
  code: RawEntity,
  raw: RawModel,
): { doc: ProjectDoc; update: ModelUpdate; questions: Suggestion[] } {
  const changes: string[] = []
  const written = code.attributes.map((a) => ({ now: a, old: columnNamed(entity.attributes, a.name) }))
  const hasKey = code.attributes.some((a) => a.isPrimaryKey)
  const matched = new Map(written.flatMap(({ now, old }) => (old ? [[old.id, corrected(old, now, hasKey, raw.exact === true)] as const] : [])))
  for (const old of entity.attributes) {
    const now = matched.get(old.id)
    const found = now ? differences(old, now) : []
    if (now && found.length === 0) matched.set(old.id, old)
    changes.push(...found)
  }
  const added = written.filter((w) => !w.old).map(({ now }) => ({ ...now, id: newId(), nullable: now.isPrimaryKey ? false : now.nullable }))
  if (added.length > 0) changes.push(`adds ${names(added)}`)

  const columns = [...entity.attributes.map((a) => matched.get(a.id) ?? a), ...added]
  const groups = code.uniqueGroups.map((g) => g.flatMap((n) => columnNamed(columns, n)?.id ?? [])).filter((g) => g.length > 1)
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id))
  const fresh = groups.filter((g) => !entity.uniqueGroups.some((o) => same(o, g)))
  const kept = raw.exact ? entity.uniqueGroups.filter((o) => groups.some((g) => same(o, g))) : entity.uniqueGroups
  if (fresh.length > 0 || kept.length < entity.uniqueGroups.length) changes.push("changes which columns are unique together")
  if (code.description && code.description !== entity.description) changes.push("changes its notes")

  let next = updateEntity(doc, entity.id, (e) => ({
    ...e,
    ...(code.description ? { description: code.description } : {}),
    attributes: columns,
    uniqueGroups: [...kept, ...fresh],
  }))
  const questions: Suggestion[] = []
  const gone: Attribute[] = []
  for (const column of entity.attributes.filter((a) => !matched.has(a.id) && !isMentioned(doc, entity, a, code, raw))) {
    const doubt = whyNeeded(doc, column, code)
    if (doubt) questions.push(askToRemove(entity, column, doubt))
    else {
      gone.push(column)
      next = removeAttribute(next, entity.id, column.id)
    }
  }
  if (gone.length > 0) changes.push(`removes ${names(gone)}`)
  return { doc: next, update: { id: entity.id, name: entity.name, changes }, questions }
}

const names = (columns: Attribute[]) => new Intl.ListFormat("en").format(columns.map((a) => a.name))

/** Classes often leave uniqueness, length and long text to a configuration elsewhere, so what they do not say is kept. SQL says it all. */
function corrected(old: Attribute, now: Attribute, hasKey: boolean, exact: boolean): Attribute {
  const { length: _length, ...rest } = now
  const type = !exact && old.type === "text" && now.type === "string" ? "text" : now.type
  const length = type === "string" ? (now.length ?? (exact ? undefined : old.length)) : undefined
  const isPrimaryKey = hasKey ? now.isPrimaryKey : old.isPrimaryKey
  return {
    ...rest,
    id: old.id,
    type,
    ...(length ? { length } : {}),
    isPrimaryKey,
    nullable: !isPrimaryKey && now.nullable,
    unique: now.unique || (!exact && old.unique),
  }
}

function differences(old: Attribute, now: Attribute): string[] {
  const name = now.name
  return [
    old.name !== name && `renames ${old.name} to ${name}`,
    old.type !== now.type && `${name} becomes ${now.type} instead of ${old.type}`,
    old.length !== now.length && (now.length ? `${name} holds up to ${now.length} characters` : `${name} has no length limit`),
    old.isPrimaryKey !== now.isPrimaryKey && (now.isPrimaryKey ? `${name} becomes part of the key` : `${name} is no longer part of the key`),
    !now.isPrimaryKey && !old.isPrimaryKey && old.nullable !== now.nullable && (now.nullable ? `${name} may be empty` : `${name} becomes required`),
    old.unique !== now.unique && (now.unique ? `${name} becomes unique` : `${name} is no longer unique`),
  ].filter((text) => text !== false)
}

/** The code does have it, in a form that is not a column there: a type that was not pasted, or a relationship without its column. */
function isMentioned(doc: ProjectDoc, entity: Entity, column: Attribute, code: RawEntity, raw: RawModel): boolean {
  const unread = [...(code.unread ?? []), ...(raw.unsure ?? []).filter((u) => u.entity === code.name).map((u) => u.column.name)]
  if (unread.some((n) => sameName(n, column.name) || column.name.startsWith(`${n}_`))) return true
  const targets = raw.links.filter((l) => l.dependent === code.name && l.columns.length === 0).map((l) => l.principal)
  return foreignKeysOf(doc, entity.id).some(
    (r) => r.columns.some((c) => c.fk === column.id) && targets.some((t) => doc.entities.some((e) => e.id === r.principalId && sameName(e.name, t))),
  )
}

const relationshipsOn = (doc: ProjectDoc, id: string) => foreignKeys(doc).filter((r) => r.columns.some((c) => c.fk === id || c.pk === id))

function whyNeeded(doc: ProjectDoc, column: Attribute, code: RawEntity): string | null {
  const [relationship] = relationshipsOn(doc, column.id)
  if (relationship) return `the relationship ${titleOf(doc, relationship)} uses it and would go too.`
  if (column.isPrimaryKey) return "it is part of the key."
  return code.missingBase ? `it may come from ${code.missingBase}, which you did not paste.` : null
}

const askToRemove = (entity: Entity, column: Attribute, doubt: string): Suggestion => ({
  key: `import:remove:${column.id}`,
  kind: "removal",
  title: `Remove ${entity.name}.${column.name}`,
  reason: `It is not in your code, but ${doubt}`,
  confidence: "medium",
  entityIds: [entity.id],
  apply: (d) =>
    removeAttribute(
      relationshipsOn(d, column.id).reduce((next, r) => dropRelationship(next, r.id), d),
      entity.id,
      column.id,
    ),
})
