import { cascadeReach } from "./deletion"
import { suggestRelationships } from "./infer"
import { entityById, fkNames, foreignKeys, isRequired, primaryKey, resolveColumns } from "./model"
import { article, human, plural, sameName, words } from "./naming"
import { plainAttributes, removeAttribute } from "./operations"
import { patchRelationship, setRequired } from "./relationshipOps"
import type { ForeignKeyRelationship, ProjectDoc } from "./types"
import type { Issue } from "./validate"

/** Issues about how the whole design behaves, rather than about one broken relationship. */

const isKeyColumn = (doc: ProjectDoc, r: ForeignKeyRelationship) => r.columns.some((c) => primaryKey(entityById(doc, r.dependentId)).some((a) => a.id === c.fk))

/** Finds rings of required foreign keys: tables that each need a row in the next before they can hold one. */
export function cycleIssues(doc: ProjectDoc): Issue[] {
  const issues: Issue[] = []
  const required = foreignKeys(doc).filter((r) => resolveColumns(doc, r) && isRequired(doc, r))

  for (const r of required.filter((f) => f.principalId === f.dependentId)) {
    const entity = entityById(doc, r.principalId)!
    issues.push({
      id: `self-required:${r.id}`,
      severity: "error",
      title: `The first ${human(entity.name)} can never be added`,
      explanation: `Every ${human(entity.name)} must point to another ${human(entity.name)}, but the first one has nobody to point to. The top of a hierarchy needs an empty ${fkNames(doc, r)}.`,
      suggestion: `Allow ${fkNames(doc, r)} to be empty.`,
      entityIds: [entity.id],
      relationshipId: r.id,
      fixes: isKeyColumn(doc, r) ? [] : [{ label: "Make it optional", apply: (d) => setRequired(d, r.id, false) }],
    })
  }

  for (const ring of findRings(required.filter((f) => f.principalId !== f.dependentId))) {
    const names = ring.map((r) => entityById(doc, r.dependentId)!.name)
    const loosen = ring.filter((r) => !isKeyColumn(doc, r))
    issues.push({
      id: `cycle:${ring
        .map((r) => r.id)
        .sort()
        .join(":")}`,
      severity: "error",
      title: `${names.join(", ")} depend on each other in a circle`,
      explanation: `${ring.map((r) => `${entityById(doc, r.dependentId)!.name} needs ${article(entityById(doc, r.principalId)!.name)} ${entityById(doc, r.principalId)!.name}`).join(", ")}. None of them can be added first, because each needs a row that does not exist yet.`,
      suggestion: "Make one of these links optional, so that a row can be added first and linked afterwards.",
      entityIds: ring.map((r) => r.dependentId),
      relationshipId: ring[0].id,
      fixes: loosen
        .slice(0, 3)
        .map((r) => ({ label: `Make ${entityById(doc, r.dependentId)!.name}.${fkNames(doc, r)} optional`, apply: (d) => setRequired(d, r.id, false) })),
    })
  }
  return issues
}

/** Each ring once, whichever table the search starts from. */
function findRings(edges: ForeignKeyRelationship[]): ForeignKeyRelationship[][] {
  const rings = new Map<string, ForeignKeyRelationship[]>()
  const done = new Set<string>()
  const visit = (id: string, path: ForeignKeyRelationship[]) => {
    for (const edge of edges.filter((e) => e.dependentId === id)) {
      const start = path.findIndex((p) => p.dependentId === edge.principalId)
      if (edge.principalId === edge.dependentId) continue
      if (start >= 0) {
        const ring = [...path.slice(start), edge]
        rings.set(
          ring
            .map((r) => r.id)
            .sort()
            .join(),
          ring,
        )
      } else if (!done.has(edge.principalId)) visit(edge.principalId, [...path, edge])
    }
    done.add(id)
  }
  for (const e of edges) if (!done.has(e.dependentId)) visit(e.dependentId, [])
  return [...rings.values()]
}

/** Deleting one row that quietly removes rows two or more tables away, or reaches one table by two routes. */
export function cascadeIssues(doc: ProjectDoc): Issue[] {
  return doc.entities.flatMap((entity): Issue[] => {
    const reach = cascadeReach(doc, entity.id)
    const issues: Issue[] = []
    const name = (id: string) => entityById(doc, id)!.name
    const deepest = reach.reduce<(typeof reach)[number] | null>((best, r) => (r.path.length > (best?.path.length ?? 1) ? r : best), null)
    if (deepest) {
      const last = deepest.path[deepest.path.length - 1]
      const tables = [...new Set(reach.map((r) => name(r.entityId)))]
      issues.push({
        id: `cascade:${entity.id}`,
        severity: "warning",
        title: `Deleting one ${human(entity.name)} can delete rows in ${tables.length} other tables`,
        explanation: `The deletes chain together: ${[entity.name, ...deepest.path.map((p) => name(p.dependentId))].join(" → ")}. Someone removing a single ${human(entity.name)} may not expect to lose ${tables.map((t) => human(plural(t))).join(", ")} as well.`,
        suggestion: "Keep the cascade only where the child rows are meaningless without their parent. Elsewhere, block the delete.",
        entityIds: [entity.id, ...new Set(reach.map((r) => r.entityId))],
        relationshipId: last.id,
        fixes: deepest.path.map((p) => ({
          label: `Block it at ${name(p.principalId)} → ${name(p.dependentId)}`,
          apply: (d) => patchRelationship(d, p.id, { onDelete: "restrict" }),
        })),
      })
    }
    const twice = [...new Set(reach.map((r) => r.entityId))].filter((id) => reach.filter((r) => r.entityId === id).length > 1)
    for (const id of twice) {
      issues.push({
        id: `cascade-paths:${entity.id}:${id}`,
        severity: "info",
        title: `${name(id)} is reached by two cascades from ${entity.name}`,
        explanation: `Deleting ${article(human(entity.name))} ${human(entity.name)} removes ${human(plural(name(id)))} along more than one route. PostgreSQL and MySQL allow this. SQL Server refuses to create the tables, with the error “may cause cycles or multiple cascade paths”.`,
        suggestion: "If you use SQL Server, change one of the routes to block the delete.",
        entityIds: [entity.id, id],
        relationshipId: reach.find((r) => r.entityId === id)!.path.at(-1)!.id,
        fixes: [],
      })
    }
    return issues
  })
}

/** A child that repeats its parent's details, such as `Employee.DepartmentName` beside `Employee.DepartmentId`. */
export function duplicatedDataIssues(doc: ProjectDoc): Issue[] {
  return foreignKeys(doc).flatMap((r): Issue[] => {
    const resolved = resolveColumns(doc, r)
    if (!resolved || r.principalId === r.dependentId) return []
    const { principal, dependent } = resolved
    return plainAttributes(doc, dependent).flatMap((a): Issue[] => {
      const source = plainAttributes(doc, principal).find((p) => p.type === a.type && sameName(a.name, `${principal.name} ${words(p.name).join(" ")}`))
      if (!source) return []
      return [
        {
          id: `duplicated:${a.id}`,
          severity: "warning",
          title: `${dependent.name}.${a.name} repeats ${principal.name}.${source.name}`,
          explanation: `${dependent.name} already knows its ${human(principal.name)} through ${fkNames(doc, r)}. Copying ${source.name} into every row means that a change must be made in many places, and any row that is missed will be wrong.`,
          suggestion: `Remove the column and read ${source.name} with a JOIN. Keep a copy only when you need the value as it was at the time, such as the price on an old order.`,
          entityIds: [dependent.id, principal.id],
          relationshipId: r.id,
          fixes: [{ label: `Remove ${a.name}`, apply: (d) => removeAttribute(d, dependent.id, a.id) }],
        },
      ]
    })
  })
}

/** Columns that look like foreign keys but are not connected. */
export function suggestionIssues(doc: ProjectDoc): Issue[] {
  return suggestRelationships(doc)
    .filter((s) => s.kind === "foreign-key")
    .map((s) => ({
      id: `unlinked:${s.key}`,
      severity: "info" as const,
      title: `${s.title.split(" → ")[0]} may be a missing relationship`,
      explanation: `${s.reason} Until it is connected, the database accepts any value here, including ids that do not exist.`,
      suggestion: "Connect it if it is a foreign key. If not, dismiss this.",
      entityIds: s.entityIds,
      fixes: [
        { label: "Connect it", apply: s.apply },
        { label: "It is not a foreign key", apply: (d: ProjectDoc) => ({ ...d, dismissed: [...d.dismissed, s.key] }) },
      ],
    }))
}
