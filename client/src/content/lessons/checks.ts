import { foreignKeys, isManyToMany, resolveColumns } from "../../engine/model"
import { sameName } from "../../engine/naming"
import { checkAllRecords } from "../../engine/recordCheck"
import type { Cell, Entity, ForeignKeyRelationship, ProjectDoc } from "../../engine/types"

/** Building blocks for judging an exercise. They look at the outcome, never at the clicks. */
export const model = (doc: ProjectDoc, name: string): Entity | undefined => doc.entities.find((e) => sameName(e.name, name))
export const hasColumn = (doc: ProjectDoc, entity: string, name: string): boolean => Boolean(model(doc, entity)?.attributes.some((a) => sameName(a.name, name)))
export const allValid = (doc: ProjectDoc): boolean => [...checkAllRecords(doc).values()].every((p) => p.length === 0)

export function values(doc: ProjectDoc, entity: string): Record<string, Cell>[] {
  const e = model(doc, entity)
  return (e ? (doc.records[e.id] ?? []) : []).map((row) => Object.fromEntries(e!.attributes.map((a) => [a.name, row.values[a.id] ?? null])))
}

export const linkBetween = (doc: ProjectDoc, parent: string, child: string): ForeignKeyRelationship | undefined =>
  foreignKeys(doc).find((r) => resolveColumns(doc, r) && r.principalId === model(doc, parent)?.id && r.dependentId === model(doc, child)?.id)

export const manyBetween = (doc: ProjectDoc, a: string, b: string): boolean =>
  doc.relationships.some(
    (r) =>
      isManyToMany(r) &&
      r.junctionId !== null &&
      [r.leftId, r.rightId].includes(model(doc, a)?.id ?? "") &&
      [r.leftId, r.rightId].includes(model(doc, b)?.id ?? ""),
  )
