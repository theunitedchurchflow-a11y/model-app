import type { Attribute, Entity, ProjectDoc } from "./types"

/** What gets saved: the model with its name and notes. */
export interface ProjectText {
  name: string
  description: string
  doc: ProjectDoc
}

/** Whether two pieces of plain data say the same. The order of keys does not count, because the database changes it. */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b))
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => sameData(x, (b as unknown[])[i]))
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>]
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((key) => sameData(x[key], y[key]))
}

type Inside<T> = (base: T, mine: T, theirs: T) => T

/**
 * One value that two people may both have changed since `base`. Undefined stands for "not there".
 * The side that changed it wins. When both did, `inside` looks closer, and otherwise mine wins, because it is saved last.
 * Something one side deleted and the other changed is kept.
 */
function either<T>(base: T | undefined, mine: T | undefined, theirs: T | undefined, inside?: Inside<T>): T | undefined {
  if (sameData(mine, base)) return theirs
  if (sameData(theirs, base) || sameData(theirs, mine)) return mine
  if (mine === undefined || theirs === undefined) return mine ?? theirs
  return inside ? inside(base ?? mine, mine, theirs) : mine
}

function mergeMap<T>(base: Record<string, T>, mine: Record<string, T>, theirs: Record<string, T>, inside?: Inside<T>): Record<string, T> {
  const merged: Record<string, T> = {}
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const value = either(base[key], mine[key], theirs[key], inside)
    if (value !== undefined) merged[key] = value
  }
  return merged
}

/** Field by field, so that one person can rename a column while another makes it required. */
const mergeFields = <T extends object>(base: T, mine: T, theirs: T): T =>
  mergeMap(base as Record<string, unknown>, mine as Record<string, unknown>, theirs as Record<string, unknown>) as T

function mergeList<T extends { id: string }>(base: T[], mine: T[], theirs: T[], inside?: Inside<T>): T[] {
  const byId = (list: T[]) => new Map(list.map((x) => [x.id, x]))
  const [b, m, t] = [byId(base), byId(mine), byId(theirs)]
  const ids = (list: T[]) => list.map((x) => x.id)
  const [first, second] = sameData(ids(mine), ids(base)) ? [theirs, mine] : [mine, theirs]
  return [...new Set([...ids(first), ...ids(second)])].flatMap((id) => either(b.get(id), m.get(id), t.get(id), inside) ?? [])
}

const mergeSet = (base: string[], mine: string[], theirs: string[]): string[] =>
  [...new Set([...theirs, ...mine])].filter((x) => (mine.includes(x) === base.includes(x) ? theirs.includes(x) : mine.includes(x)))

const mergeEntity: Inside<Entity> = (base, mine, theirs) => ({
  ...mergeFields(base, mine, theirs),
  attributes: mergeList<Attribute>(base.attributes, mine.attributes, theirs.attributes, mergeFields),
})

/** Drops what points to a model that one of the two sides deleted. */
function tidy(doc: ProjectDoc): ProjectDoc {
  const known = new Set(doc.entities.map((e) => e.id))
  const only = <T>(map: Record<string, T>) => Object.fromEntries(Object.entries(map).filter(([id]) => known.has(id)))
  const relationships = doc.relationships.filter((r) =>
    r.kind === "many-to-many" ? known.has(r.leftId) && known.has(r.rightId) : known.has(r.principalId) && known.has(r.dependentId),
  )
  const links = new Set(relationships.map((r) => r.id))
  const kept = (id: string | null, ids: Set<string>) => (id && ids.has(id) ? id : null)
  return {
    ...doc,
    relationships: relationships.map((r) =>
      r.kind === "many-to-many"
        ? { ...r, junctionId: kept(r.junctionId, known), leftRelId: kept(r.leftRelId, links), rightRelId: kept(r.rightRelId, links) }
        : r,
    ),
    records: only(doc.records),
    positions: only(doc.positions),
    collapsed: doc.collapsed.filter((id) => known.has(id)),
  }
}

function mergeDocs(base: ProjectDoc, mine: ProjectDoc, theirs: ProjectDoc): ProjectDoc {
  const folders = mergeMap(base.folders ?? {}, mine.folders ?? {}, theirs.folders ?? {})
  return tidy({
    version: 1,
    entities: mergeList(base.entities, mine.entities, theirs.entities, mergeEntity),
    relationships: mergeList(base.relationships, mine.relationships, theirs.relationships),
    records: mergeMap(base.records, mine.records, theirs.records, (b, m, t) =>
      mergeList(b, m, t, (x, y, z) => ({ id: y.id, values: mergeMap(x.values, y.values, z.values) })),
    ),
    positions: mergeMap(base.positions, mine.positions, theirs.positions),
    collapsed: mergeSet(base.collapsed, mine.collapsed, theirs.collapsed),
    dismissed: mergeSet(base.dismissed, mine.dismissed, theirs.dismissed),
    ...(Object.keys(folders).length > 0 ? { folders } : {}),
  })
}

/** Joins the changes two people made to the same project since `base`, so that neither loses their work. */
export const mergeProjects: Inside<ProjectText> = (base, mine, theirs) => ({
  name: either(base.name, mine.name, theirs.name) ?? mine.name,
  description: either(base.description, mine.description, theirs.description) ?? mine.description,
  doc: either(base.doc, mine.doc, theirs.doc, mergeDocs) ?? mine.doc,
})
