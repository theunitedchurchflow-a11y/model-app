import { cascadeIssues, cycleIssues, duplicatedDataIssues, suggestionIssues } from "./validateDesign"
import {
  entityById,
  fkIsUnique,
  foreignKeys,
  isForeignKey,
  isManyToMany,
  isReferenceableKey,
  isUniqueSet,
  primaryKey,
  relationshipById,
  resolveColumns,
  titleOf,
} from "./model"
import { article, human, plural, sameName } from "./naming"
import { dropRelationship, freeName, updateAttribute, updateEntity } from "./operations"
import { alignUniqueness, connectManyToMany, createForeignKeyColumns, ensurePrimaryKey, isBroken, patchRelationship, setRequired } from "./relationshipOps"
import type { Entity, ForeignKeyRelationship, ProjectDoc } from "./types"

export type Severity = "error" | "warning" | "info"

export interface Fix {
  label: string
  apply: (doc: ProjectDoc) => ProjectDoc
}

export interface Issue {
  id: string
  severity: Severity
  title: string
  /** What is wrong and why it matters. */
  explanation: string
  /** What to do about it. */
  suggestion: string
  entityIds: string[]
  relationshipId?: string
  /** Offered, never applied without the learner choosing it. */
  fixes: Fix[]
}

const RANK: Record<Severity, number> = { error: 0, warning: 1, info: 2 }

/** Every modelling problem, worst first. Pure rules: the same model always gives the same answer. */
export function validateDoc(doc: ProjectDoc): Issue[] {
  return [
    ...nameIssues(doc),
    ...keyIssues(doc),
    ...foreignKeys(doc).flatMap((r) => foreignKeyIssues(doc, r)),
    ...duplicateRelationshipIssues(doc),
    ...junctionIssues(doc),
    ...cycleIssues(doc),
    ...cascadeIssues(doc),
    ...duplicatedDataIssues(doc),
    ...suggestionIssues(doc),
  ].sort((a, b) => RANK[a.severity] - RANK[b.severity])
}

export const issuesFor = (issues: Issue[], id: string): Issue[] => issues.filter((i) => i.relationshipId === id || i.entityIds.includes(id))

function nameIssues(doc: ProjectDoc): Issue[] {
  const issues: Issue[] = []
  doc.entities.forEach((e, index) => {
    if (!e.name.trim()) {
      issues.push({
        id: `name-empty:${e.id}`,
        severity: "error",
        title: "A model has no name",
        explanation: "Every table needs a name, or no query could refer to it.",
        suggestion: "Give the model a name.",
        entityIds: [e.id],
        fixes: [],
      })
    } else if (doc.entities.findIndex((o) => sameName(o.name, e.name)) !== index) {
      const name = freeName(
        doc.entities.map((o) => o.name),
        e.name,
      )
      issues.push({
        id: `name-duplicate:${e.id}`,
        severity: "error",
        title: `Two models are called ${e.name}`,
        explanation: "A database cannot hold two tables with the same name, and code could not tell the two classes apart.",
        suggestion: "Rename one of them.",
        entityIds: [e.id],
        fixes: [{ label: `Rename to ${name}`, apply: (d) => updateEntity(d, e.id, (x) => ({ ...x, name })) }],
      })
    }
    const repeated = e.attributes.filter((a, i) => !a.name.trim() || e.attributes.findIndex((o) => sameName(o.name, a.name)) !== i)
    for (const a of repeated) {
      issues.push({
        id: `column-name:${a.id}`,
        severity: "error",
        title: a.name.trim() ? `${e.name} has two columns called ${a.name}` : `A column in ${e.name} has no name`,
        explanation: "Each column in a table needs its own name.",
        suggestion: "Rename or remove one of the columns.",
        entityIds: [e.id],
        fixes: [],
      })
    }
  })
  return issues
}

function keyIssues(doc: ProjectDoc): Issue[] {
  return doc.entities
    .filter((e) => primaryKey(e).length === 0)
    .map((e) => ({
      id: `no-primary-key:${e.id}`,
      severity: "error" as const,
      title: `${e.name} has no primary key`,
      explanation: `Without a primary key there is no reliable way to point at one particular ${human(e.name)}. No other table can reference ${e.name}, and two identical rows cannot be told apart.`,
      suggestion: "Mark a column whose value is always present and never repeats, or add an Id column.",
      entityIds: [e.id],
      fixes: [{ label: "Add a primary key", apply: (d: ProjectDoc) => ensurePrimaryKey(d, e.id) }],
    }))
}

function foreignKeyIssues(doc: ProjectDoc, r: ForeignKeyRelationship): Issue[] {
  const resolved = resolveColumns(doc, r)
  if (!resolved) return missingForeignKey(doc, r)
  const { principal, dependent, pairs } = resolved
  const issues: Issue[] = []
  const base = { entityIds: [principal.id, dependent.id], relationshipId: r.id }
  const names = pairs.map((p) => p.fk.name).join(" + ")

  for (const { fk, pk } of pairs) {
    if (fk.type === pk.type) continue
    issues.push({
      ...base,
      id: `fk-type:${r.id}:${fk.id}`,
      severity: "error",
      title: `${dependent.name}.${fk.name} has the wrong type`,
      explanation: `${fk.name} is ${fk.type}, but it must hold values copied from ${principal.name}.${pk.name}, which is ${pk.type}. A database refuses a foreign key whose type does not match the key it points to.`,
      suggestion: `Make both columns ${pk.type}.`,
      fixes: [{ label: `Change ${fk.name} to ${pk.type}`, apply: (d) => updateAttribute(d, dependent.id, fk.id, { type: pk.type, length: pk.length }) }],
    })
  }

  if (
    !isReferenceableKey(
      principal,
      pairs.map((p) => p.pk.id),
    )
  ) {
    const target = pairs.map((p) => p.pk.name).join(" + ")
    const key = primaryKey(principal)
    issues.push({
      ...base,
      id: `fk-target:${r.id}`,
      severity: "error",
      title: `${principal.name}.${target} is not a key`,
      explanation: `${dependent.name}.${names} points to ${target}, but nothing stops two ${human(plural(principal.name))} from having the same ${target}. The database could not tell which one you meant, so it refuses the relationship.`,
      suggestion:
        key.length > 0 ? `Point to the whole primary key (${key.map((k) => k.name).join(" + ")}) instead.` : `Give ${principal.name} a primary key first.`,
      fixes:
        key.length === 1 && pairs.length === 1
          ? [
              {
                label: `Point to ${principal.name}.${key[0].name}`,
                apply: (d) => patchRelationship(d, r.id, { columns: [{ fk: pairs[0].fk.id, pk: key[0].id }] }),
              },
            ]
          : [],
    })
  }

  issues.push(...cardinalityIssues(doc, r, dependent, principal, names, base))
  issues.push(...optionalityIssues(doc, r, dependent, principal, names, base))
  return issues
}

type Base = Pick<Issue, "entityIds" | "relationshipId">

function cardinalityIssues(doc: ProjectDoc, r: ForeignKeyRelationship, dependent: Entity, principal: Entity, names: string, base: Base): Issue[] {
  const unique = fkIsUnique(doc, r)
  if (r.kind === "one-to-one" && !unique) {
    return [
      {
        ...base,
        id: `cardinality:${r.id}`,
        severity: "error",
        title: `Nothing makes ${titleOf(doc, r)} one-to-one`,
        explanation: `This is described as one-to-one, but ${dependent.name}.${names} may repeat. Several ${human(plural(dependent.name))} could then point to the same ${human(principal.name)}, which is one-to-many.`,
        suggestion: `Make ${names} unique, or change the relationship to one-to-many.`,
        fixes: [
          { label: `Make ${names} unique`, apply: (d) => alignUniqueness(d, r.id) },
          { label: "Change to one-to-many", apply: (d) => patchRelationship(d, r.id, { kind: "one-to-many" }) },
        ],
      },
    ]
  }
  if (r.kind === "one-to-many" && unique) {
    return [
      {
        ...base,
        id: `cardinality:${r.id}`,
        severity: "warning",
        title: `${titleOf(doc, r)} can only ever be one-to-one`,
        explanation: `This is described as one-to-many, but ${dependent.name}.${names} must be unique. A second ${human(dependent.name)} for the same ${human(principal.name)} would be refused.`,
        suggestion: `Change the relationship to one-to-one, or allow ${names} to repeat.`,
        fixes: [
          { label: "Change to one-to-one", apply: (d) => patchRelationship(d, r.id, { kind: "one-to-one" }) },
          ...(primaryKey(dependent).some((a) => r.columns.some((c) => c.fk === a.id))
            ? []
            : [{ label: `Allow ${names} to repeat`, apply: (d: ProjectDoc) => alignUniqueness(d, r.id) }]),
        ],
      },
    ]
  }
  return []
}

function optionalityIssues(doc: ProjectDoc, r: ForeignKeyRelationship, dependent: Entity, principal: Entity, names: string, base: Base): Issue[] {
  const { pairs } = resolveColumns(doc, r)!
  const nullable = pairs.filter((p) => p.fk.nullable).length
  const optional: Fix = { label: "Make it optional", apply: (d) => setRequired(d, r.id, false) }
  const required: Fix = { label: "Make it required", apply: (d) => setRequired(d, r.id, true) }
  if (nullable > 0 && nullable < pairs.length) {
    return [
      {
        ...base,
        id: `optionality:${r.id}`,
        severity: "warning",
        title: `It is unclear whether ${dependent.name} needs ${article(principal.name)} ${principal.name}`,
        explanation: `Some columns of this foreign key (${names}) may be empty and others may not. A half-filled key is neither a link nor the absence of one, and most databases skip checking it.`,
        suggestion: "Make all of its columns required, or all of them optional.",
        fixes: [required, ...(pairs.some((p) => p.fk.isPrimaryKey) ? [] : [optional])],
      },
    ]
  }
  if (r.onDelete === "set-null" && nullable === 0) {
    return [
      {
        ...base,
        id: `set-null:${r.id}`,
        severity: "error",
        title: `${dependent.name}.${names} cannot be emptied`,
        explanation: `When ${article(human(principal.name))} ${human(principal.name)} is deleted, this relationship tries to set ${names} to NULL. But ${names} is required, so the delete would fail.`,
        suggestion: "Let the column be empty, or choose another delete rule.",
        fixes: [
          ...(pairs.some((p) => p.fk.isPrimaryKey) ? [] : [optional]),
          { label: "Block the delete instead", apply: (d) => patchRelationship(d, r.id, { onDelete: "restrict" }) },
        ],
      },
    ]
  }
  return []
}

function missingForeignKey(doc: ProjectDoc, r: ForeignKeyRelationship): Issue[] {
  const principal = entityById(doc, r.principalId)
  const dependent = entityById(doc, r.dependentId)
  const base = { relationshipId: r.id, entityIds: [r.principalId, r.dependentId] }
  const remove: Fix = { label: "Remove the relationship", apply: (d) => dropRelationship(d, r.id) }
  if (!principal || !dependent) {
    return [
      {
        ...base,
        id: `missing-entity:${r.id}`,
        severity: "error",
        title: "A relationship points to a deleted model",
        explanation: "One of its two models no longer exists.",
        suggestion: "Remove the relationship.",
        fixes: [remove],
      },
    ]
  }
  const targetGone = r.columns.length > 0 && r.columns.some((c) => !principal.attributes.some((a) => a.id === c.pk))
  return [
    {
      ...base,
      id: `missing-fk:${r.id}`,
      severity: "error",
      title: targetGone ? `${titleOf(doc, r)} points to a key that does not exist` : `${titleOf(doc, r)} has no foreign key`,
      explanation: targetGone
        ? `The column of ${principal.name} that this foreign key referenced is gone, so its values no longer mean anything.`
        : `The line says these models are related, but ${dependent.name} has no column recording which ${human(principal.name)} each row belongs to. The database would have nothing to match on.`,
      suggestion: targetGone ? `Reconnect it to ${principal.name}’s primary key.` : `Add a foreign key column to ${dependent.name}.`,
      fixes: [{ label: targetGone ? "Reconnect to the primary key" : "Add the foreign key", apply: (d) => repairForeignKey(d, r) }, remove],
    },
  ]
}

function repairForeignKey(doc: ProjectDoc, r: ForeignKeyRelationship): ProjectDoc {
  const prepared = ensurePrimaryKey(doc, r.principalId)
  const dependent = entityById(prepared, r.dependentId)!
  const key = primaryKey(entityById(prepared, r.principalId))
  const surviving = r.columns.map((c) => dependent.attributes.find((a) => a.id === c.fk)).filter((a) => a !== undefined)
  if (surviving.length === 1 && key.length === 1) return patchRelationship(prepared, r.id, { columns: [{ fk: surviving[0].id, pk: key[0].id }] })
  const made = createForeignKeyColumns(prepared, r.principalId, r.dependentId, { required: r.onDelete !== "set-null" })
  return alignUniqueness(patchRelationship(made.doc, r.id, { columns: made.columns }), r.id)
}

function duplicateRelationshipIssues(doc: ProjectDoc): Issue[] {
  const seen = new Map<string, string>()
  return doc.relationships.flatMap((r): Issue[] => {
    const signature = isForeignKey(r)
      ? `fk:${r.dependentId}:${r.columns
          .map((c) => c.fk)
          .sort()
          .join()}:${r.principalId}`
      : `nn:${[r.leftId, r.rightId].sort().join()}:${r.junctionId ?? ""}`
    if (isForeignKey(r) && isBroken(doc, r)) return []
    if (!seen.has(signature)) {
      seen.set(signature, r.id)
      return []
    }
    return [
      {
        id: `duplicate:${r.id}`,
        severity: "warning",
        title: `${titleOf(doc, r)} is defined twice`,
        explanation: "Two relationships describe the same link. The second adds nothing, and an ORM would generate two confusing sets of properties for it.",
        suggestion: "Keep one of them.",
        entityIds: isForeignKey(r) ? [r.principalId, r.dependentId] : [r.leftId, r.rightId],
        relationshipId: r.id,
        fixes: [{ label: "Remove the duplicate", apply: (d) => dropRelationship(d, r.id) }],
      },
    ]
  })
}

function junctionIssues(doc: ProjectDoc): Issue[] {
  return doc.relationships.filter(isManyToMany).flatMap((m): Issue[] => {
    const left = entityById(doc, m.leftId)
    const right = entityById(doc, m.rightId)
    if (!left || !right) return []
    const base = { relationshipId: m.id, entityIds: [left.id, right.id, ...(m.junctionId ? [m.junctionId] : [])] }
    const junction = entityById(doc, m.junctionId)
    const links = [m.leftRelId, m.rightRelId].map((id) => relationshipById(doc, id))
    if (!junction || !links.every(isForeignKey)) {
      return [
        {
          ...base,
          id: `missing-junction:${m.id}`,
          severity: "error",
          title: `${left.name} ↔ ${right.name} has no ${junction ? "complete " : ""}junction table`,
          explanation: `A foreign key column holds one value per row. ${left.name}.${right.name}Id could name only one ${human(right.name)}, and the other way round, so neither table can store a many-to-many link by itself.`,
          suggestion: "Add a third table in which each row links one of each.",
          fixes: [{ label: "Create the junction table", apply: (d) => connectManyToMany(d, left.id, right.id, m.id).doc }],
        },
      ]
    }
    const columns = links.filter(isForeignKey).flatMap((r) => r.columns.map((c) => c.fk))
    if (isUniqueSet(junction, columns)) return []
    return [
      {
        ...base,
        id: `junction-repeat:${m.id}`,
        severity: "info",
        title: `${junction.name} can link the same pair twice`,
        explanation: `Nothing stops two rows of ${junction.name} from joining the same ${human(left.name)} and ${human(right.name)}. That is right if repeats mean something, such as buying a product twice. Otherwise it creates duplicates in your results.`,
        suggestion: "If each pair should appear once, make the two foreign keys unique together.",
        fixes: [{ label: "Allow each pair once", apply: (d) => updateEntity(d, junction.id, (e) => ({ ...e, uniqueGroups: [...e.uniqueGroups, columns] })) }],
      },
    ]
  })
}
