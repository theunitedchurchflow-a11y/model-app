import { entityById, foreignKeysOf, primaryKey, resolveColumns } from "../../engine/model"
import { newId } from "../../engine/model"
import { setCell, setRows } from "../../engine/operations"
import { makeRow } from "../../engine/sampleData"
import type { ProjectDoc } from "../../engine/types"
import { missingKey } from "./CellEditor"

export interface Mistake {
  id: string
  label: string
  apply: (doc: ProjectDoc) => ProjectDoc
}

/** Deliberate mistakes, each on a real table of this model, so a learner can see what the database would refuse. */
export function mistakesFor(doc: ProjectDoc, entityIds: string[]): Mistake[] {
  const entities = entityIds.map((id) => entityById(doc, id)).filter((e) => e !== undefined)
  const child = entities.flatMap((e) => foreignKeysOf(doc, e.id).filter((r) => resolveColumns(doc, r) && (doc.records[e.id] ?? []).length > 0))
  const link = child[0]
  const required = child.flatMap((r) =>
    resolveColumns(doc, r)!
      .pairs.filter((p) => !p.fk.nullable)
      .map((p) => ({ r, fk: p.fk })),
  )[0]
  const keyed = entities.find((e) => primaryKey(e).length === 1 && (doc.records[e.id] ?? []).length > 0)
  const mistakes: Mistake[] = []
  if (link) {
    const { dependent, principal, pairs } = resolveColumns(doc, link)!
    mistakes.push({
      id: "orphan",
      label: `Point ${dependent.name} to a ${principal.name} that does not exist`,
      apply: (d) => setCell(d, dependent.id, d.records[dependent.id][0].id, pairs[0].fk.id, missingKey(pairs[0].fk)),
    })
  }
  if (required) {
    const name = entityById(doc, required.r.dependentId)!.name
    mistakes.push({
      id: "empty",
      label: `Leave ${name}.${required.fk.name} empty`,
      apply: (d) => setCell(d, required.r.dependentId, d.records[required.r.dependentId][0].id, required.fk.id, null),
    })
  }
  if (keyed) {
    const key = primaryKey(keyed)[0]
    mistakes.push({
      id: "duplicate",
      label: `Use the same ${keyed.name}.${key.name} twice`,
      apply: (d) => {
        const rows = d.records[keyed.id]
        const copy = makeRow(d, keyed) ?? { ...rows[0], id: newId() }
        return setRows(d, keyed.id, [...rows, { ...copy, values: { ...copy.values, [key.id]: rows[0].values[key.id] } }])
      },
    })
  }
  return mistakes
}
