import { entityById, foreignKeys, isRequired, resolveColumns } from "./model"
import { linksOf, rowById, rowKey, rowLabel, type RowRef } from "./linking"
import type { ForeignKeyRelationship, ProjectDoc } from "./types"

export interface DeletionStep {
  entityId: string
  rowId: string
  /** Why this row is affected. Null for the row the learner chose. */
  relationshipId: string | null
  text: string
}

export interface DeletionResult {
  /** True when a rule refuses the delete. Nothing changes then: a database undoes the whole statement. */
  blocked: boolean
  blockers: DeletionStep[]
  deleted: DeletionStep[]
  emptied: DeletionStep[]
  after: ProjectDoc
}

/** Works out what `DELETE FROM … WHERE id = …` would really do, following each relationship's delete rule. */
export function simulateDelete(doc: ProjectDoc, target: RowRef): DeletionResult {
  const name = (ref: RowRef) => rowLabel(entityById(doc, ref.entityId)!, rowById(doc, ref.entityId, ref.rowId))
  const deleted = new Map<string, DeletionStep>([
    [rowKey(target.entityId, target.rowId), { ...target, relationshipId: null, text: `${name(target)} is deleted.` }],
  ])
  const emptied: (DeletionStep & { fkIds: string[] })[] = []
  const restricted: DeletionStep[] = []
  const links = new Map(foreignKeys(doc).map((r) => [r.id, linksOf(doc, r)]))

  const queue: RowRef[] = [target]
  while (queue.length > 0) {
    const current = queue.shift()!
    for (const r of foreignKeys(doc).filter((f) => f.principalId === current.entityId)) {
      const dependentName = entityById(doc, r.dependentId)?.name ?? ""
      for (const link of links.get(r.id)!.filter((l) => l.principalRowId === current.rowId)) {
        const child: RowRef = { entityId: link.dependentId, rowId: link.dependentRowId }
        const key = rowKey(child.entityId, child.rowId)
        const step = { ...child, relationshipId: r.id }
        const rule = effectiveRule(doc, r)
        if (rule === "restrict")
          restricted.push({ ...step, text: `${dependentName} “${name(child)}” still points to ${name(current)}, and this relationship says RESTRICT.` })
        else if (rule === "set-null")
          emptied.push({ ...step, fkIds: link.fkIds, text: `${dependentName} “${name(child)}” is kept, and its link to ${name(current)} becomes empty.` })
        else if (!deleted.has(key)) {
          deleted.set(key, { ...step, text: `${dependentName} “${name(child)}” is deleted too, because it belonged to ${name(current)}.` })
          queue.push(child)
        }
      }
    }
  }

  // A row that is itself being deleted no longer objects, and has no link left to empty.
  const blockers = restricted.filter((s) => !deleted.has(rowKey(s.entityId, s.rowId)))
  const survivors = emptied.filter((s) => !deleted.has(rowKey(s.entityId, s.rowId)))
  const blocked = blockers.length > 0
  return { blocked, blockers, deleted: [...deleted.values()], emptied: survivors, after: blocked ? doc : applyDeletion(doc, deleted, survivors) }
}

/** SET NULL on a required column fails in a real database, which has the same result as refusing the delete. */
const effectiveRule = (doc: ProjectDoc, r: ForeignKeyRelationship) => (r.onDelete === "set-null" && isRequired(doc, r) ? "restrict" : r.onDelete)

function applyDeletion(doc: ProjectDoc, deleted: Map<string, DeletionStep>, emptied: (DeletionStep & { fkIds: string[] })[]): ProjectDoc {
  const records = Object.fromEntries(
    Object.entries(doc.records).map(([entityId, rows]) => [
      entityId,
      rows
        .filter((row) => !deleted.has(rowKey(entityId, row.id)))
        .map((row) => {
          const cleared = emptied.filter((s) => s.entityId === entityId && s.rowId === row.id).flatMap((s) => s.fkIds)
          return cleared.length === 0 ? row : { ...row, values: { ...row.values, ...Object.fromEntries(cleared.map((id) => [id, null])) } }
        }),
    ]),
  )
  return { ...doc, records }
}

/** Tables that lose rows when a row of this table is deleted, following cascades. */
export function cascadeReach(doc: ProjectDoc, entityId: string): { entityId: string; path: ForeignKeyRelationship[] }[] {
  const found: { entityId: string; path: ForeignKeyRelationship[] }[] = []
  const visit = (id: string, path: ForeignKeyRelationship[]) => {
    for (const r of foreignKeys(doc)) {
      if (r.principalId !== id || r.dependentId === id || r.onDelete !== "cascade" || !resolveColumns(doc, r)) continue
      if (path.includes(r) || path.length > 12 || found.length > 400 || r.dependentId === entityId) continue
      const next = [...path, r]
      found.push({ entityId: r.dependentId, path: next })
      visit(r.dependentId, next)
    }
  }
  visit(entityId, [])
  return found
}
