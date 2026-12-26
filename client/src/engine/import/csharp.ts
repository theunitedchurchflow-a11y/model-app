import { sameName, stripId } from "../naming"
import type { DataType } from "../types"
import { isBaseName, isOnlyABase, missingKeys, onlyOnce, withInherited, type TypeSource } from "./inherit"
import { markConventionalKey, rawColumn, skippedColumns, type RawEntity, type RawModel } from "./raw"
import { balanced, enumNames, stripComments } from "./source"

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
  const classes = onlyOnce(findClasses(text))
  const values = new Map(classes.filter((c) => isValueObject(c, classes)).map((c) => [c.name, c]))
  const names = new Set(classes.filter((c) => !isOnlyABase(c, classes) && !values.has(c.name)).map((c) => c.name))
  const enums = enumNames(text)
  const model: RawModel = { entities: [], links: [], manyToMany: [], warnings: [] }
  const navigations: Navigation[] = []
  const keys = missingKeys("Id", TYPES)
  const skipped = skippedColumns()
  const unsure: NonNullable<RawModel["unsure"]> = []
  const typeOf = (type: string, bare: string) => (/^byte\[\]\??$/.test(type) ? "binary" : enums.has(bare) ? "string" : TYPES[bare])
  const isOptional = (p: { type: string; attributes: string }) => /\?$|^Nullable</.test(p.type) && !/\[\s*Required/.test(p.attributes)

  for (const c of classes) {
    if (!names.has(c.name) || isOnlyABase(c, classes)) continue
    const entity: RawEntity = { name: c.name, attributes: [], uniqueGroups: [] }
    const { members, missing } = withInherited(c, classes, findProperties)
    for (const p of members) {
      const collection =
        /^(?:I?Collection|I?List|IEnumerable|HashSet|ISet|I?ReadOnlyCollection|I?ReadOnlyList)<\s*(\w+)\s*>\??$/.exec(p.type) ?? /^(\w+)\[\]$/.exec(p.type)
      const bare = (collection?.[1] ?? p.type).replace(/\?$/, "").replace(/^Nullable<(\w+)>$/, "$1")
      if (/\[\s*NotMapped/.test(p.attributes)) continue
      if (names.has(bare)) {
        // A base that is a table of its own keeps its relationships; only its columns are repeated.
        if (p.owner !== c.name && names.has(p.owner)) continue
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
      // No table holds these on its own, so they can only be stored as JSON in a column.
      const isBytes = /^byte\[\]\??$/.test(p.type)
      const isPlainList = collection !== null && !isBytes && (values.has(bare) || enums.has(bare) || bare in TYPES)
      if (isPlainList || /^I?(?:ReadOnly)?Dictionary</.test(p.type)) {
        entity.attributes.push(rawColumn(p.name, "json", { nullable: isOptional(p) }))
        continue
      }
      const value = collection ? undefined : values.get(bare)
      if (value) {
        // Entity Framework stores the parts of a value object in the table that uses it: `DayRate_Amount`.
        for (const part of withInherited(value, classes, findProperties).members) {
          const type = typeOf(part.type, part.type.replace(/\?$/, ""))
          if (type) entity.attributes.push(rawColumn(`${p.name}_${part.name}`, type, { nullable: isOptional(p) || isOptional(part) }))
          else if (!/\[\s*NotMapped/.test(part.attributes)) skipped.add(part.type, `${c.name}.${p.name}.${part.name}`)
        }
        continue
      }
      const type = typeOf(p.type, bare)
      if (!type && !collection && couldBeEnum(p, bare, members)) {
        unsure.push({ type: bare, entity: c.name, column: rawColumn(p.name, "string", { nullable: isOptional(p) }) })
        continue
      }
      if (!type) {
        skipped.add(p.type, `${c.name}.${p.name}`)
        continue
      }
      const length = /(?:MaxLength|StringLength)\(\s*(\d+)/.exec(p.attributes)?.[1]
      entity.attributes.push(
        rawColumn(p.name, type, {
          nullable: isOptional(p),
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
    const keyed = markConventionalKey(entity)
    // By convention `IEntity<Guid>` is an interface, which gives a class no properties.
    keys.fill(
      keyed,
      missing.find((b) => !/^I[A-Z]/.test(b.name)),
    )
    model.entities.push(keyed)
  }
  model.unsure = unsure
  model.warnings.push(...skipped.warnings(), ...keys.warnings())
  if (classes.length === 0) model.warnings.push("No classes were found. Paste classes such as: public class Department { public int Id { get; set; } }")
  linkNavigations(model, navigations)
  return model
}

/**
 * A type that was not pasted is an enum or a class. A class shows itself: it is virtual, set to `null!`, marked with `[ForeignKey]`,
 * or stored in an Id column beside it.
 */
function couldBeEnum(p: Property, type: string, members: Property[]): boolean {
  if (!/^(?!I[A-Z])[A-Z]\w*$/.test(type) || type in TYPES) return false
  if (p.isVirtual || /\[\s*ForeignKey/.test(p.attributes)) return false
  if (p.start !== undefined) return p.start.startsWith(`${type}.`)
  return !members.some((o) => sameName(o.name, `${p.name}Id`) || sameName(o.name, `${type}Id`))
}

const listNames = (text: string) => [...text.matchAll(/nameof\((?:\w+\.)*(\w+)\)|"([^"]+)"/g)].map((m) => m[1] ?? m[2])

interface ClassSource extends TypeSource {
  attributes: string
  /** A struct, or a class that takes its values on its first line: `class Money(decimal amount)`. */
  isCompact: boolean
}

/**
 * Has no key and no table of its own: `[Owned] class Money`, `class Money : ValueObject`, or a compact class without a key that
 * another class has as a property.
 */
function isValueObject(c: ClassSource, all: ClassSource[]): boolean {
  if (/\[\s*Owned\b/.test(c.attributes) || c.bases.some((b) => b.name === "ValueObject")) return true
  if (!c.isCompact || c.bases.some((b) => !/^I[A-Z]/.test(b.name))) return false
  const hasKey = findProperties(c.body).some((p) => /\[\s*Key\b/.test(p.attributes) || sameName(p.name, "Id") || sameName(p.name, `${c.name}Id`))
  return !hasKey && all.some((o) => o !== c && findProperties(o.body).some((p) => new RegExp(`\\b${c.name}\\b`).test(p.type)))
}

const splitTypes = (text = "") =>
  text
    .split(",")
    .map((t) => t.trim().replace(/^System\./, ""))
    .filter(Boolean)

function findClasses(text: string): ClassSource[] {
  const found: ClassSource[] = []
  const pattern =
    /((?:\[[^\]]*\]\s*)*)((?:(?:public|internal|sealed|partial|abstract|static|readonly)\s+)*)\b(class|record(?:\s+(?:struct|class))?|struct)\s+(\w+)\s*(?:<([^>]*)>)?\s*(\((?:[^()]|\([^()]*\))*\))?([^{;]*)([{;])/g
  for (const m of text.matchAll(pattern)) {
    const [whole, attributes, modifiers, keyword, name, generics, parameters, rest, end] = m
    if (/DbContext/.test(whole) || /\bstatic\b/.test(modifiers) || (end === ";" && !parameters)) continue
    const bases = /^\s*:([\s\S]*)$/.exec(rest.split(/\bwhere\b/)[0].replace(/\([\s\S]*\)/, ""))?.[1] ?? ""
    const own = splitTypes(generics)
    found.push({
      name,
      attributes,
      // The parameters of a record are its properties. Those of a class are not.
      body: (keyword.startsWith("record") ? asProperties(parameters) : "") + (end === "{" ? balanced(text, m.index + whole.length - 1).body : ""),
      isCompact: parameters !== undefined || keyword.endsWith("struct"),
      shared: /\babstract\b/.test(modifiers) || own.length > 0 || isBaseName(name),
      generics: own,
      bases: [...bases.matchAll(/(?:\w+\.)*(\w+)\s*(?:<((?:[^<>]|<[^<>]*>)*)>)?/g)].map((b) => ({ name: b[1], args: splitTypes(b[2]) })),
    })
  }
  return found
}

/** `(decimal Amount, string Currency = "EUR")` → `public decimal Amount { get; } public string Currency { get; }` */
const asProperties = (parameters = "") =>
  [...parameters.slice(1, -1).matchAll(/(?:^|,)\s*((?:\[[^\]]*\]\s*)*)([\w.]+(?:<[^()]*?>)?(?:\[\])?\??)\s+(\w+)\s*(?==|,|$)/g)]
    .map((m) => `${m[1].replace(/\[\s*property\s*:/g, "[")}public ${m[2]} ${m[3]} { get; }\n`)
    .join("")

interface Property {
  attributes: string
  type: string
  name: string
  isVirtual: boolean
  /** What it is set to: `= Status.Open`. */
  start: string | undefined
}

function findProperties(body: string): Property[] {
  const pattern =
    /((?:\[[^\]]*\]\s*)*)public\s+((?:(?:virtual|required|override|new)\s+)*)([\w.]+(?:<[^>]+>)?(?:\[\])?\??)\s+(\w+)\s*\{\s*get(?=(?:[^{}]*\}\s*=\s*([^;]*))?)/g
  return [...body.matchAll(pattern)].map((m) => ({
    attributes: m[1],
    type: m[3].replace(/\s/g, "").replace(/^System\./, ""),
    name: m[4],
    isVirtual: /\bvirtual\b/.test(m[2]),
    start: m[5]?.trim(),
  }))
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
