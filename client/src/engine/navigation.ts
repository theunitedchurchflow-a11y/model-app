import { entityById, foreignKeys, attributeById } from "./model"
import { pascal, plural, sameName, stripId } from "./naming"
import type { ForeignKeyRelationship, ProjectDoc } from "./types"

/** Names for the properties that let code walk a relationship: `employee.Department` and `department.Employees`. */
export interface NavigationNames {
  /** On the dependent, pointing to one principal. */
  reference: string
  /** On the principal, pointing to its dependents (a collection, or one object for one-to-one). */
  inverse: string
}

const SELF_INVERSE: Record<string, string> = {
  Parent: "Children",
  Manager: "DirectReports",
  Supervisor: "Subordinates",
  ReportsTo: "DirectReports",
  ReplyTo: "Replies",
}

/** Pascal-case names, unique within each entity and never equal to a column or to the class itself. */
export function navigationNames(doc: ProjectDoc): Map<string, NavigationNames> {
  const result = new Map<string, NavigationNames>()
  const used = new Map(doc.entities.map((e) => [e.id, new Set([pascal(e.name), ...e.attributes.map((a) => pascal(a.name))])]))
  const claim = (entityId: string, options: string[]): string => {
    const taken = used.get(entityId) ?? new Set<string>()
    let name = options.find((o) => !taken.has(o))
    for (let n = 2; !name; n++) if (!taken.has(`${options[0]}${n}`)) name = `${options[0]}${n}`
    taken.add(name)
    return name
  }

  const all = foreignKeys(doc)
  for (const r of all) {
    const principal = entityById(doc, r.principalId)
    const dependent = entityById(doc, r.dependentId)
    if (!principal || !dependent) continue
    const [P, D] = [pascal(principal.name), pascal(dependent.name)]
    const role = roleOf(doc, r) ?? P
    const siblings = all.filter((o) => o.principalId === r.principalId && o.dependentId === r.dependentId).length
    const many = r.kind === "one-to-one" ? D : plural(D)

    const reference = claim(dependent.id, [role, role === D ? `Parent${P}` : `${role}Ref`, `${role}${P}`])
    let inverse = [many, `${role}${many}`]
    if (principal.id === dependent.id) inverse = [SELF_INVERSE[role] ?? (role.startsWith("Parent") ? `Child${many}` : `${role}Of${many}`), `${role}${many}`]
    else if (siblings > 1 && !sameName(role, P)) inverse = [`${many}As${role}`, `${role}${many}`]
    result.set(r.id, { reference, inverse: claim(principal.id, inverse) })
  }
  return result
}

/** The part the principal plays, read from the column name: `ManagerId` → `Manager`. */
export function roleOf(doc: ProjectDoc, r: ForeignKeyRelationship): string | null {
  if (r.columns.length !== 1) return null
  const fk = attributeById(entityById(doc, r.dependentId), r.columns[0].fk)
  return fk ? stripId(fk.name) : null
}
