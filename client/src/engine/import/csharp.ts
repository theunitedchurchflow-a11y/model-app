import { sameName, stripId } from "../naming"
import type { DataType } from "../types"
import { markConventionalKey, rawColumn, type RawEntity, type RawModel } from "./raw"
import { balanced, stripComments } from "./source"

const TYPES: Record<string, DataType> = {
  int: "int",
  short: "int",
  byte: "int",
  Int32: "int",
  Int16: "int",
  uint: "int",
  long: "bigint",
  Int64: "bigint",
  Guid: "uuid",
  string: "string",
  String: "string",
  char: "string",
  decimal: "decimal",
  Decimal: "decimal",
  double: "float",
  float: "float",
  Double: "float",
  bool: "boolean",
  Boolean: "boolean",
  DateOnly: "date",
  DateTime: "datetime",
  DateTimeOffset: "datetime",
  TimeOnly: "datetime",
  TimeSpan: "datetime",
}

interface Navigation {
  owner: string
  name: string
  target: string
  many: boolean
  /** Column named by `[ForeignKey]`. */
  foreignKey: string[]
}

/** Reads Entity Framework style classes: scalar properties become columns, class-typed ones become relationships. */
export function parseCsharp(source: string): RawModel {
  const text = stripComments(source)
  const classes = findClasses(text)
  const names = new Set(classes.map((c) => c.name))
  const enums = new Set([...text.matchAll(/\benum\s+(\w+)/g)].map((m) => m[1]))
  const model: RawModel = { entities: [], links: [], manyToMany: [], warnings: [] }
  const navigations: Navigation[] = []

  for (const c of classes) {
    const entity: RawEntity = { name: c.name, attributes: [], uniqueGroups: [] }
    for (const p of findProperties(c.body)) {
      const collection =
        /^(?:I?Collection|I?List|IEnumerable|HashSet|ISet|I?ReadOnlyCollection|I?ReadOnlyList)<\s*(\w+)\s*>\??$/.exec(p.type) ?? /^(\w+)\[\]$/.exec(p.type)
      const bare = (collection?.[1] ?? p.type).replace(/\?$/, "").replace(/^Nullable<(\w+)>$/, "$1")
      if (/\[\s*NotMapped/.test(p.attributes)) continue
      if (names.has(bare)) {
        const fk = /\[\s*ForeignKey\(\s*(?:nameof\((?:\w+\.)*(\w+)\)|"([^"]+)")/.exec(p.attributes)
        navigations.push({
          owner: c.name,
          name: p.name,
          target: bare,
          many: collection !== null,
          foreignKey: (fk?.[1] ?? fk?.[2] ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        })
        continue
      }
      const type = p.type === "byte[]" ? undefined : enums.has(bare) ? "string" : TYPES[bare]
      if (!type) {
        model.warnings.push(`${c.name}.${p.name} has the type ${p.type}, which is not a column or a known model, so it was skipped.`)
        continue
      }
      const length = /(?:MaxLength|StringLength)\(\s*(\d+)/.exec(p.attributes)?.[1]
      const nullable = /\?$/.test(p.type) || /^Nullable</.test(p.type)
      entity.attributes.push(
        rawColumn(p.name, type, {
          nullable: nullable && !/\[\s*Required/.test(p.attributes),
          isPrimaryKey: /\[\s*Key\b/.test(p.attributes),
          ...(length && type === "string" ? { length: Number(length) } : {}),
        }),
      )
    }
    const composite = /\[\s*PrimaryKey\(([^\]]*)\)\s*\]/.exec(c.attributes)?.[1]
    if (composite) for (const n of listNames(composite)) entity.attributes.filter((a) => a.name === n).forEach((a) => (a.isPrimaryKey = true))
    for (const m of c.attributes.matchAll(/\[\s*Index\(([^\]]*?)IsUnique\s*=\s*true/g)) {
      const columns = listNames(m[1])
      if (columns.length === 1) entity.attributes.filter((a) => a.name === columns[0]).forEach((a) => (a.unique = true))
      else entity.uniqueGroups.push(columns)
    }
    model.entities.push(markConventionalKey(entity))
  }
  if (classes.length === 0) model.warnings.push("No classes were found. Paste classes such as: public class Department { public int Id { get; set; } }")
  linkNavigations(model, navigations)
  return model
}

const listNames = (text: string) => [...text.matchAll(/nameof\((?:\w+\.)*(\w+)\)|"([^"]+)"/g)].map((m) => m[1] ?? m[2])

function findClasses(text: string) {
  const found: { name: string; attributes: string; body: string }[] = []
  for (const m of text.matchAll(/((?:\[[^\]]*\]\s*)*)(?:(?:public|internal|sealed|partial|abstract|static)\s+)*(?:class|record)\s+(\w+)[^{;(]*\{/g)) {
    if (/DbContext/.test(m[0])) continue
    found.push({ name: m[2], attributes: m[1], body: balanced(text, m.index + m[0].length - 1).body })
  }
  return found
}

function findProperties(body: string) {
  return [...body.matchAll(/((?:\[[^\]]*\]\s*)*)public\s+(?:(?:virtual|required|override|new)\s+)*([\w.]+(?:<[^>]+>)?(?:\[\])?\??)\s+(\w+)\s*\{\s*get/g)].map(
    (m) => ({
      attributes: m[1],
      type: m[2].replace(/\s/g, "").replace(/^System\./, ""),
      name: m[3],
    }),
  )
}

function linkNavigations(model: RawModel, navigations: Navigation[]): void {
  const entity = (name: string) => model.entities.find((e) => e.name === name)!
  const inverse = (n: Navigation) => navigations.filter((o) => o.owner === n.target && o.target === n.owner && o !== n)

  for (const n of navigations.filter((x) => !x.many)) {
    const owner = entity(n.owner)
    const named = n.foreignKey.filter((f) => owner.attributes.some((a) => a.name === f))
    // `[ForeignKey]` may sit on the scalar's side of the pair; otherwise `Department` is stored in `DepartmentId`.
    const conventional = owner.attributes.find(
      (a) => !a.isPrimaryKey && (sameName(a.name, `${n.name}Id`) || (sameName(stripId(a.name) ?? "", n.target) && sameName(n.name, n.target))),
    )
    const columns = named.length > 0 ? named : conventional ? [conventional.name] : []
    const others = inverse(n)
    const partner = others.find((o) => !o.many)
    if (columns.length === 0 && partner && n.owner !== n.target) {
      const partnerHolds = entity(partner.owner).attributes.some((a) => sameName(a.name, `${partner.name}Id`)) || partner.foreignKey.length > 0
      if (partnerHolds || navigations.indexOf(partner) < navigations.indexOf(n)) continue // the other side stores the key
    }
    const oneToOne = partner !== undefined && !others.some((o) => o.many) && n.owner !== n.target
    const required = columns.length > 0 && columns.every((c) => !owner.attributes.find((a) => a.name === c)?.nullable)
    // EF Core's own default: cascade when required.
    model.links.push({
      dependent: n.owner,
      principal: n.target,
      columns,
      references: [],
      onDelete: required && n.owner !== n.target ? "cascade" : "restrict",
      oneToOne,
    })
  }

  for (const n of navigations.filter((x) => x.many)) {
    const back = inverse(n)
    if (back.some((o) => !o.many) || model.links.some((l) => l.dependent === n.target && l.principal === n.owner)) continue
    if (back.some((o) => o.many)) {
      if (navigations.indexOf(n) < navigations.indexOf(back.find((o) => o.many)!)) model.manyToMany.push([n.owner, n.target])
      continue
    }
    const child = entity(n.target)
    const column = child.attributes.find((a) => sameName(a.name, `${n.owner}Id`) && !(a.isPrimaryKey && n.owner === n.target))
    model.links.push({ dependent: n.target, principal: n.owner, columns: column ? [column.name] : [], references: [], onDelete: "restrict", oneToOne: false })
  }
}
