import { entityById, foreignKeys, isForeignKey, isManyToMany, isSelfReference, primaryKey, relationshipById, resolveColumns, type Resolved } from "../model"
import { camel, pascal, plural } from "../naming"
import { navigationNames, type NavigationNames } from "../navigation"
import { sampleValue } from "../sampleValues"
import { seeded } from "../random"
import type { Attribute, Cell, Entity, ForeignKeyRelationship, ProjectDoc, SampleRow } from "../types"

export type CodeLanguage = "csharp" | "typescript" | "sql" | "prisma"

export interface CodeLine {
  text: string
  /** What this line does, for a beginner. */
  note?: string
}

export interface CodeFile {
  name: string
  language: CodeLanguage
  about: string
  lines: CodeLine[]
  /** The model this file is about, when it is about one. */
  modelId?: string
}

/** Collects lines with optional notes. */
export class Code {
  readonly lines: CodeLine[] = []
  add(text = "", note?: string): this {
    for (const [i, t] of text.split("\n").entries()) this.lines.push(note && i === 0 ? { text: t, note } : { text: t })
    return this
  }
  gap(): this {
    if (this.lines.length > 0 && this.lines[this.lines.length - 1].text !== "") this.lines.push({ text: "" })
    return this
  }
  file(name: string, language: CodeLanguage, about: string): CodeFile {
    while (this.lines.at(-1)?.text === "") this.lines.pop()
    return { name, language, about, lines: this.lines }
  }
}

export interface Link extends Resolved {
  r: ForeignKeyRelationship
  nav: NavigationNames
  self: boolean
  required: boolean
}

/** The part of a model that code is generated for. */
export interface Scope {
  doc: ProjectDoc
  entities: Entity[]
  links: Link[]
  /** The relationship the usage examples are about. */
  focus: Focus | null
}

export type Focus = { kind: "link"; link: Link } | { kind: "many"; near: Link; far: Link; junction: Entity }

/** With a relationship: its own tables. Without one: the whole model, with examples for the first relationship. */
export function scopeFor(full: ProjectDoc, relationshipId: string | null): Scope {
  const r = relationshipById(full, relationshipId)
  const ids = !r ? null : isForeignKey(r) ? [r.principalId, r.dependentId] : [r.leftId, r.junctionId, r.rightId]
  const entities = ids ? full.entities.filter((e) => ids.includes(e.id)) : full.entities
  const kept = new Set(entities.map((e) => e.id))
  // Navigation names are chosen inside the scope, so the code never mentions a class that is not shown.
  const doc: ProjectDoc = {
    ...full,
    entities,
    relationships: full.relationships.filter((x) =>
      isForeignKey(x)
        ? kept.has(x.principalId) && kept.has(x.dependentId)
        : x.junctionId !== null && kept.has(x.junctionId) && kept.has(x.leftId) && kept.has(x.rightId),
    ),
  }
  const names = navigationNames(doc)
  const links = foreignKeys(doc).flatMap((f): Link[] => {
    const resolved = resolveColumns(doc, f)
    return resolved ? [{ ...resolved, r: f, nav: names.get(f.id)!, self: isSelfReference(f), required: resolved.pairs.every((p) => !p.fk.nullable) }] : []
  })
  const chosen = relationshipById(doc, relationshipId) ?? doc.relationships.find((x) => isForeignKey(x) && links.some((l) => l.r.id === x.id))
  return { doc, entities, links, focus: focusOf(doc, links, chosen?.id ?? null) }
}

function focusOf(doc: ProjectDoc, links: Link[], id: string | null): Focus | null {
  const r = relationshipById(doc, id)
  const link = links.find((l) => l.r.id === id)
  if (link) return { kind: "link", link }
  if (!isManyToMany(r)) return null
  const [near, far] = [r.leftRelId, r.rightRelId].map((x) => links.find((l) => l.r.id === x))
  const junction = entityById(doc, r.junctionId)
  return near && far && junction ? { kind: "many", near, far, junction } : null
}

export const linksFrom = (scope: Scope, entity: Entity): Link[] => scope.links.filter((l) => l.dependent.id === entity.id)
export const linksTo = (scope: Scope, entity: Entity): Link[] => scope.links.filter((l) => l.principal.id === entity.id)

/** A whole-number or UUID key that the database fills in by itself. */
export const isGenerated = (scope: Scope, entity: Entity, a: Attribute): boolean =>
  a.isPrimaryKey &&
  entity.attributes.filter((x) => x.isPrimaryKey).length === 1 &&
  ["int", "bigint", "uuid"].includes(a.type) &&
  !linksFrom(scope, entity).some((l) => l.pairs.some((p) => p.fk.id === a.id))

const RESERVED_VARIABLES = new Set(
  "class new default delete return import export function package switch case enum event object string int decimal double float bool char long short byte in is as for if else do while try catch finally throw this base null true false public private protected internal static void namespace using operator interface params ref out lock checked const continue break goto var let await yield typeof instanceof with super extends arguments eval".split(
    " ",
  ),
)
export const variable = (name: string): string => (RESERVED_VARIABLES.has(camel(name)) ? `${camel(name)}Item` : camel(name))
export const variables = (name: string): string => (plural(name) === name ? `${camel(name)}List` : camel(plural(pascal(name))))

/** The first sample row that fits, or made-up values when there is no data. */
export function exampleValue(doc: ProjectDoc, entity: Entity, a: Attribute, row?: SampleRow): Cell {
  const stored = (row ?? doc.records[entity.id]?.[0])?.values[a.id]
  return stored ?? sampleValue(entity, { ...a, nullable: false }, 0, seeded(3))
}

/** A parent to move a child to in the examples: not its own, and one that breaks no unique key if there is any. */
export function moveTarget(doc: ProjectDoc, l: Link, child?: SampleRow): { index: number; clashes: boolean } {
  const parents = doc.records[l.principal.id] ?? []
  const siblings = (doc.records[l.dependent.id] ?? []).filter((row) => row !== child)
  const keys = [primaryKey(l.dependent), ...uniqueSets(l.dependent)].filter((key) => key.some((a) => l.pairs.some((p) => p.fk.id === a.id)))
  const moved = (parent: SampleRow) => ({ ...child?.values, ...Object.fromEntries(l.pairs.map((p) => [p.fk.id, parent.values[p.pk.id]])) })
  const isOwn = (parent: SampleRow) => l.pairs.every((p) => child?.values[p.fk.id] === parent.values[p.pk.id])
  const isFree = (parent: SampleRow) => {
    const values = moved(parent)
    return !keys.some((key) => siblings.some((row) => key.every((a) => row.values[a.id] === values[a.id])))
  }
  const others = parents.flatMap((p, i) => (isOwn(p) ? [] : [i]))
  const free = others.find((i) => isFree(parents[i]))
  return { index: free ?? others[0] ?? 1, clashes: free === undefined && others.length > 0 }
}

/** The digits of a binary value, which is kept as PostgreSQL writes it: `\x89504e47`. */
export const hexOf = (value: Cell): string => String(value).replace(/^\\x/, "")

/** Added to the note of a move that the sample data would refuse. */
export const clashNote = (clashes: boolean): string =>
  clashes ? " With this sample data the new value repeats one that must be unique, so the database refuses it until the other row is moved or deleted." : ""

/** Columns a person fills in: not generated keys and not foreign keys. */
export const editableColumns = (scope: Scope, entity: Entity): Attribute[] => {
  const fks = new Set(linksFrom(scope, entity).flatMap((l) => l.pairs.map((p) => p.fk.id)))
  return entity.attributes.filter((a) => !fks.has(a.id) && !isGenerated(scope, entity, a))
}

export const uniqueSets = (entity: Entity): Attribute[][] => [
  ...entity.attributes.filter((a) => a.unique && !(a.isPrimaryKey && entity.attributes.filter((x) => x.isPrimaryKey).length === 1)).map((a) => [a]),
  ...entity.uniqueGroups.map((g) => entity.attributes.filter((a) => g.includes(a.id))),
]

/** What happens to the children, in words, for the comment beside a delete. */
export function deleteEffect(link: Link): string {
  const [child, parent] = [plural(link.dependent.name), link.principal.name]
  if (link.r.onDelete === "cascade") return `The database deletes the related ${child} too (CASCADE).`
  if (link.r.onDelete === "set-null") return `The related ${child} stay, with an empty foreign key (SET NULL).`
  return `This fails while any ${child} still point to the ${parent} (RESTRICT). Move or delete them first.`
}
