import { sameName, stripId } from "../naming"
import type { Attribute, DataType } from "../types"
import { CONFIGURES, parseConfigurations, type EntityConfig } from "./efConfig"
import { linkConfigured, type Navigation } from "./efLinks"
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

/**
 * Reads Entity Framework style classes: scalar properties become columns, class-typed ones become relationships.
 * Where the code configures them, that decides instead of the conventions.
 * `known` holds models that are not in the source but that it may refer to.
 */
export function parseCsharp(source: string, known: RawEntity[] = []): RawModel {
  const text = stripComments(source)
  const configs = parseConfigurations(text)
  const classes = onlyOnce(findClasses(text)).filter((c) => !CONFIGURES.test(c.body))
  const embedded = embeddedClasses(classes, configs)
  const values = new Map(classes.filter((c) => embedded.has(c.name) || (!configs.has(c.name) && isValueObject(c, classes))).map((c) => [c.name, c]))
  const names = new Set(classes.filter((c) => !isOnlyABase(c, classes) && !values.has(c.name)).map((c) => c.name))
  const enums = enumNames(text)
  const others = known.filter((k) => !names.has(k.name) && !values.has(k.name) && !enums.has(k.name) && !(k.name in TYPES))
  const linkable = new Set([...names, ...others.map((k) => k.name)])
  const model: RawModel = { entities: [], links: [], manyToMany: [], warnings: [] }
  const navigations: Navigation[] = []
  const keys = missingKeys("Id", TYPES, known)
  const skipped = skippedColumns()
  const unsure: NonNullable<RawModel["unsure"]> = []
  const propertyTypes = new Map<string, string>()
  const typeOf = (type: string, bare: string) => (/^byte\[\]\??$/.test(type) ? "binary" : enums.has(bare) ? "string" : TYPES[bare])
  const isOptional = (p: { type: string; attributes: string }) => /\?$|^Nullable</.test(p.type) && !/\[\s*Required/.test(p.attributes)

  for (const c of classes) {
    if (!names.has(c.name) || isOnlyABase(c, classes)) continue
    const entity: RawEntity = { name: c.name, attributes: [], uniqueGroups: [] }
    const { members, missing } = withInherited(c, classes, findProperties)
    const config = configs.get(c.name)
    /** `insideOptional`: a part of something that may be missing as a whole can be empty, whatever is said about the part. */
    const push = (path: string, type: DataType, nullable: boolean, more: Partial<Attribute> = {}, insideOptional = false) => {
      const said = config?.properties.get(path)
      const stored = said?.type ?? type
      const length = stored === "string" ? (said?.length ?? more.length) : undefined
      const { length: _length, ...rest } = more
      entity.attributes.push(
        rawColumn(path, stored, {
          ...rest,
          nullable: insideOptional || (said?.required === undefined ? nullable : !said.required),
          ...(length ? { length } : {}),
        }),
      )
    }
    /** Entity Framework stores the parts of a value object in the table that uses it: `DayRate_Amount`. */
    const pushParts = (value: ClassSource, path: string, optional: boolean, above: string[] = []) => {
      for (const part of withInherited(value, classes, findProperties).members) {
        const at = `${path}_${part.name}`
        if (/\[\s*NotMapped/.test(part.attributes) || config?.ignored.has(at)) continue
        const { bare, isList } = readType(part.type)
        const inner = isList ? undefined : values.get(bare)
        const type = typeOf(part.type, bare) ?? (config?.properties.get(at)?.converted ? "string" : undefined)
        if (config?.owned.get(at) === "json" || (isList && type !== "binary" && (bare in TYPES || values.has(bare) || enums.has(bare))))
          push(at, "json", isOptional(part), {}, optional)
        else if (inner && !above.includes(bare)) pushParts(inner, at, optional || isOptional(part), [...above, bare])
        else if (type) push(at, type, isOptional(part), {}, optional)
        else skip(part.type, path, `.${part.name}`)
      }
    }
    const skip = (type: string, property: string, part = "") => {
      skipped.add(type, `${c.name}.${property}${part}`)
      entity.unread = [...(entity.unread ?? []), property]
    }
    // By convention `IEntity<Guid>` is an interface, which gives a class no properties.
    const base = missing.find((b) => !/^I[A-Z]/.test(b.name))
    if (base) entity.missingBase = base.name
    for (const p of members) {
      const { bare, isList } = readType(p.type)
      propertyTypes.set(`${c.name}.${p.name}`, bare)
      if (/\[\s*NotMapped/.test(p.attributes) || config?.ignored.has(p.name)) continue
      const said = config?.properties.get(p.name)
      if (config?.owned.get(p.name) === "json" || said?.type === "json") {
        push(p.name, "json", isOptional(p))
        continue
      }
      if (linkable.has(bare)) {
        // A base that is a table of its own keeps its relationships; only its columns are repeated.
        if (p.owner !== c.name && names.has(p.owner)) continue
        const fk = /\[\s*ForeignKey\(\s*(?:nameof\((?:\w+\.)*(\w+)\)|"([^"]+)")/.exec(p.attributes)
        navigations.push({
          owner: c.name,
          name: p.name,
          target: bare,
          many: isList,
          optional: isOptional(p),
          foreignKey: (fk?.[1] ?? fk?.[2] ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        })
        continue
      }
      // No table holds these on its own, so they can only be stored as JSON in a column.
      const isBytes = /^byte\[\]\??$/.test(p.type)
      const isPlainList = isList && !isBytes && (values.has(bare) || enums.has(bare) || bare in TYPES)
      if (isPlainList || /^I?(?:ReadOnly)?Dictionary</.test(p.type)) {
        push(p.name, "json", isOptional(p))
        continue
      }
      const value = isList ? undefined : values.get(bare)
      if (value && !said?.converted) {
        pushParts(value, p.name, isOptional(p), [bare])
        continue
      }
      const type = typeOf(p.type, bare) ?? (said?.converted ? "string" : undefined)
      if (!type && !isList && couldBeEnum(p, bare, members)) {
        unsure.push({ type: bare, entity: c.name, column: rawColumn(p.name, "string", { nullable: isOptional(p) }) })
        continue
      }
      if (!type) {
        skip(p.type, p.name)
        continue
      }
      const length = /(?:MaxLength|StringLength)\(\s*(\d+)/.exec(p.attributes)?.[1]
      push(p.name, type, isOptional(p), { isPrimaryKey: /\[\s*Key\b/.test(p.attributes), ...(length ? { length: Number(length) } : {}) })
    }
    const composite = /\[\s*PrimaryKey\(([^\]]*)\)\s*\]/.exec(c.attributes)?.[1]
    if (composite) for (const n of listNames(composite)) entity.attributes.filter((a) => a.name === n).forEach((a) => (a.isPrimaryKey = true))
    for (const m of c.attributes.matchAll(/\[\s*Index\(([^\]]*?)IsUnique\s*=\s*true/g)) {
      const columns = listNames(m[1])
      if (columns.length === 1) entity.attributes.filter((a) => a.name === columns[0]).forEach((a) => (a.unique = true))
      else entity.uniqueGroups.push(columns)
    }
    if (config) {
      const named = (n: string) => entity.attributes.filter((a) => a.name === n)
      if (config.key.length > 0) entity.attributes.forEach((a) => (a.isPrimaryKey = config.key.includes(a.name)))
      for (const columns of config.unique)
        if (columns.length === 1) named(columns[0]).forEach((a) => (a.unique = true))
        else entity.uniqueGroups.push(columns)
    }
    const keyed = markConventionalKey(entity)
    keys.fill(keyed, base)
    model.entities.push(keyed)
  }
  model.unsure = unsure
  model.embedded = [...embedded]
  model.warnings.push(...skipped.warnings(), ...keys.warnings())
  if (classes.length === 0) model.warnings.push("No classes were found. Paste classes such as: public class Department { public int Id { get; set; } }")
  else if (model.entities.length === 0 && configs.size > 0)
    model.warnings.push(`This configures ${new Intl.ListFormat("en").format(configs.keys())}, but the classes are not here. Paste them too.`)

  const answered = linkConfigured(model, configs, navigations, {
    entity: (name) => [...model.entities, ...others].find((e) => e.name === name),
    typeOf: (owner, property) => propertyTypes.get(`${owner}.${property}`),
  })
  linkNavigations(
    model,
    navigations.filter((n) => !answered.has(`${n.owner}.${n.name}`)),
    others,
  )
  // A property and a configuration that names only the type can both describe the same column.
  model.links = model.links.filter(
    (l) => l.stated || l.columns.length === 0 || !model.links.some((s) => s.stated && s.dependent === l.dependent && s.columns.join() === l.columns.join()),
  )
  return model
}

/** What a property holds, and whether it holds several. */
function readType(type: string): { bare: string; isList: boolean } {
  const list = /^(?:I?Collection|I?List|IEnumerable|HashSet|ISet|I?ReadOnlyCollection|I?ReadOnlyList)<\s*(\w+)\s*>\??$/.exec(type) ?? /^(\w+)\[\]$/.exec(type)
  return { bare: (list?.[1] ?? type).replace(/\?$/, "").replace(/^Nullable<(\w+)>$/, "$1"), isList: list !== null }
}

/**
 * Classes that the configuration stores inside the models that use them, as columns or as JSON. They have no table of their own.
 * That holds for a class only when every property of its type is stored so, or belongs to such a class itself.
 */
function embeddedClasses(classes: ClassSource[], configs: Map<string, EntityConfig>): Set<string> {
  const embedded = new Set<string>()
  if (configs.size === 0) return embedded
  const uses = new Map<string, { owner: string; isInside: boolean }[]>()
  for (const c of classes) {
    if (isOnlyABase(c, classes)) continue
    const config = configs.get(c.name)
    for (const p of withInherited(c, classes, findProperties).members) {
      const said = config?.properties.get(p.name)
      const owned = config?.owned.get(p.name)
      const isInside = /\[\s*NotMapped/.test(p.attributes) || config?.ignored.has(p.name) || said?.converted || owned === "columns" || owned === "json"
      // `Dictionary<Guid, Answer>` uses `Answer` too.
      for (const name of new Set(p.type.match(/\w+/g))) uses.set(name, [...(uses.get(name) ?? []), { owner: c.name, isInside: Boolean(isInside) }])
    }
  }
  for (let size = -1; size !== embedded.size;) {
    size = embedded.size
    for (const c of classes) if (!configs.has(c.name) && uses.get(c.name)?.every((u) => u.isInside || embedded.has(u.owner))) embedded.add(c.name)
  }
  return embedded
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

function linkNavigations(model: RawModel, navigations: Navigation[], others: RawEntity[]): void {
  const entity = (name: string) => [...model.entities, ...others].find((e) => e.name === name)!
  const inverse = (n: Navigation) => navigations.filter((o) => o.owner === n.target && o.target === n.owner && o !== n)

  for (const n of navigations.filter((x) => !x.many)) {
    const owner = entity(n.owner)
    const named = n.foreignKey.filter((f) => owner.attributes.some((a) => a.name === f))
    // `[ForeignKey]` may sit on the scalar's side of the pair; otherwise `Department` is stored in `DepartmentId`.
    const isWholeKey = (a: Attribute) => a.isPrimaryKey && owner.attributes.filter((o) => o.isPrimaryKey).length === 1
    const conventional = owner.attributes.find(
      (a) => !isWholeKey(a) && (sameName(a.name, `${n.name}Id`) || (sameName(stripId(a.name) ?? "", n.target) && sameName(n.name, n.target))),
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
