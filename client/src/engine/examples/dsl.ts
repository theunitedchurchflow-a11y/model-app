import { applyCertainJunctions, junctionPair } from "../infer"
import { column } from "../operations"
import { connect, markJunction } from "../relationshipOps"
import { generateRecords } from "../sampleData"
import { emptyDoc, type DataType, type DeleteRule, type Entity, type ProjectDoc, type RelationshipType } from "../types"

/**
 * A short way to write example models.
 * Columns: `"Id int pk"`, `"Email string(120) unique"`, `"ManagerId int null"`.
 */
export interface ExampleSpec {
  models: Record<string, { about?: string; columns: string[]; unique?: string[][] }>
  links: { from: string; type: Exclude<RelationshipType, "many-to-many">; to: string; fk: string[]; onDelete?: DeleteRule }[]
  /** Tables to describe as junctions although their key does not prove it. */
  junctions?: string[]
  seed?: number
}

export function buildExample(spec: ExampleSpec): ProjectDoc {
  let doc: ProjectDoc = emptyDoc()
  const id = (model: string, name: string) => `${model}.${name}`
  doc.entities = Object.entries(spec.models).map(([name, m]): Entity => ({
    id: name,
    name,
    ...(m.about ? { description: m.about } : {}),
    attributes: m.columns.map((text) => {
      const [column_, typeText, ...flags] = text.split(" ")
      const [, type, length] = /^(\w+?)(?:\((\d+)\))?$/.exec(typeText)!
      return {
        ...column(column_, type as DataType, {
          isPrimaryKey: flags.includes("pk"),
          nullable: flags.includes("null"),
          unique: flags.includes("unique"),
          ...(length ? { length: Number(length) } : {}),
        }),
        id: id(name, column_),
      }
    }),
    uniqueGroups: (m.unique ?? []).map((g) => g.map((c) => id(name, c))),
  }))
  for (const link of spec.links) {
    const [principal, dependent] = link.type === "many-to-one" ? [link.to, link.from] : [link.from, link.to]
    const keys = doc.entities.find((e) => e.id === principal)!.attributes.filter((a) => a.isPrimaryKey)
    const columns = link.fk.map((c, i) => ({ fk: id(dependent, c), pk: keys[i].id }))
    const holder = doc.entities.find((e) => e.id === dependent)!
    const required = columns.every((c) => !holder.attributes.find((a) => a.id === c.fk)?.nullable)
    doc = connect(doc, { fromId: link.from, toId: link.to, type: link.type, required, onDelete: link.onDelete ?? "restrict", columns }).doc
  }
  doc = applyCertainJunctions(doc)
  for (const name of spec.junctions ?? []) {
    const pair = junctionPair(
      doc,
      doc.entities.find((e) => e.id === name)!,
    )
    if (pair) doc = markJunction(doc, name, pair.links[0], pair.links[1]).doc
  }
  return generateRecords(doc, spec.seed)
}
