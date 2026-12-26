import { foreignKeysOf, primaryKey, resolveColumns } from "./model"
import { article, human } from "./naming"
import type { Attribute, Cell, Entity, ProjectDoc, SampleRow } from "./types"

export type RecordProblemCode = "orphan" | "partial-key" | "duplicate-key" | "duplicate-value" | "missing-value" | "wrong-type"

export interface RecordProblem {
  code: RecordProblemCode
  rowId: string
  attributeIds: string[]
  message: string
}

const TYPE_CHECK: Partial<Record<Attribute["type"], { ok: (v: Cell) => boolean; expected: string }>> = {
  int: { ok: (v) => Number.isInteger(v), expected: "a whole number" },
  bigint: { ok: (v) => Number.isInteger(v), expected: "a whole number" },
  decimal: { ok: (v) => typeof v === "number", expected: "a number" },
  float: { ok: (v) => typeof v === "number", expected: "a number" },
  boolean: { ok: (v) => typeof v === "boolean", expected: "true or false" },
  uuid: { ok: (v) => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v), expected: "a UUID" },
  date: { ok: (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)), expected: "a date such as 2026-03-14" },
  datetime: {
    ok: (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v.replace(" ", "T"))),
    expected: "a date and time such as 2026-03-14 09:30",
  },
  binary: { ok: (v) => typeof v === "string" && /^\\x(?:[0-9a-f]{2})*$/i.test(v), expected: "bytes written as \\x89504e47" },
}

/** Everything a real database would refuse about a table's rows. */
export function checkRecords(doc: ProjectDoc, entity: Entity): RecordProblem[] {
  const rows = doc.records[entity.id] ?? []
  return [...rows.flatMap((row) => checkValues(entity, row)), ...duplicates(entity, rows), ...foreignKeyProblems(doc, entity, rows)]
}

export const checkAllRecords = (doc: ProjectDoc): Map<string, RecordProblem[]> => new Map(doc.entities.map((e) => [e.id, checkRecords(doc, e)]))

function checkValues(entity: Entity, row: SampleRow): RecordProblem[] {
  return entity.attributes.flatMap((a): RecordProblem[] => {
    const value = row.values[a.id] ?? null
    const problem = (code: RecordProblemCode, message: string): RecordProblem[] => [{ code, rowId: row.id, attributeIds: [a.id], message }]
    if (value === null) return a.nullable ? [] : problem("missing-value", `${a.name} is required, so it cannot be empty.`)
    const check = TYPE_CHECK[a.type]
    if (check && !check.ok(value)) return problem("wrong-type", `${a.name} must be ${check.expected}, but this is “${String(value)}”.`)
    if (a.length && typeof value === "string" && value.length > a.length) return problem("wrong-type", `${a.name} holds at most ${a.length} characters.`)
    return []
  })
}

function duplicates(entity: Entity, rows: SampleRow[]): RecordProblem[] {
  const pk = primaryKey(entity)
  const keys = [
    ...(pk.length > 0 ? [{ columns: pk, code: "duplicate-key" as const }] : []),
    ...entity.attributes.filter((a) => a.unique && !(a.isPrimaryKey && pk.length === 1)).map((a) => ({ columns: [a], code: "duplicate-value" as const })),
    ...entity.uniqueGroups.map((g) => ({ columns: entity.attributes.filter((a) => g.includes(a.id)), code: "duplicate-value" as const })),
  ]
  return keys.flatMap(({ columns, code }) => {
    const seen = new Set<string>()
    return rows.flatMap((row): RecordProblem[] => {
      const values = columns.map((c) => row.values[c.id] ?? null)
      if (values.includes(null)) return []
      const key = JSON.stringify(values)
      if (!seen.has(key)) {
        seen.add(key)
        return []
      }
      const names = columns.map((c) => c.name).join(" + ")
      const shown = values.map(String).join(", ")
      return [
        {
          code,
          rowId: row.id,
          attributeIds: columns.map((c) => c.id),
          message:
            code === "duplicate-key"
              ? `Another row already has the primary key ${names} = ${shown}. A primary key must identify exactly one row.`
              : `${names} must be unique, but another row already has ${shown}.`,
        },
      ]
    })
  })
}

function foreignKeyProblems(doc: ProjectDoc, entity: Entity, rows: SampleRow[]): RecordProblem[] {
  return foreignKeysOf(doc, entity.id).flatMap((r) => {
    const resolved = resolveColumns(doc, r)
    if (!resolved) return []
    const { principal, pairs } = resolved
    const parents = doc.records[principal.id] ?? []
    return rows.flatMap((row): RecordProblem[] => {
      const values = pairs.map((p) => row.values[p.fk.id] ?? null)
      if (values.every((v) => v === null)) return []
      const attributeIds = pairs.map((p) => p.fk.id)
      if (values.includes(null)) {
        return [
          {
            code: "partial-key",
            rowId: row.id,
            attributeIds,
            message: `Only part of this foreign key is filled in. Most databases then skip the check, so the link to ${principal.name} means nothing.`,
          },
        ]
      }
      if (parents.some((parent) => pairs.every((p, i) => parent.values[p.pk.id] === values[i]))) return []
      const wanted = pairs.map((p, i) => `${p.pk.name} = ${String(values[i])}`).join(" and ")
      return [
        {
          code: "orphan",
          rowId: row.id,
          attributeIds,
          message: `There is no ${human(principal.name)} with ${wanted}. A foreign key must point to ${article(human(principal.name))} ${human(principal.name)} that exists, so a database would refuse this row.`,
        },
      ]
    })
  })
}
