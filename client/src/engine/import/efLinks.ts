import { sameName } from "../naming"
import type { Attribute, DataType } from "../types"
import type { EntityConfig, LinkConfig } from "./efConfig"
import { rawColumn, type RawEntity, type RawLink, type RawModel } from "./raw"

/** A property that leads to another model. */
export interface Navigation {
  owner: string
  name: string
  target: string
  many: boolean
  optional: boolean
  /** Column named by `[ForeignKey]`. */
  foreignKey: string[]
}

interface Known {
  /** Also the models that are not in the source. */
  entity: (name: string) => RawEntity | undefined
  /** The type of a property, without its collection. */
  typeOf: (owner: string, property: string) => string | undefined
}

const keyOf = (e: RawEntity | undefined): Attribute[] => e?.attributes.filter((a) => a.isPrimaryKey) ?? []

/**
 * Adds the relationships that the configuration describes, and the junction tables that no class stands for.
 * Returns the properties they answer for, as `Owner.Property`, so that those are not guessed at a second time.
 */
export function linkConfigured(model: RawModel, configs: Map<string, EntityConfig>, navigations: Navigation[], known: Known): Set<string> {
  const answered = new Set<string>()
  for (const config of configs.values()) {
    if (!model.entities.some((e) => e.name === config.name)) continue
    for (const link of config.links) {
      const other = link.type ?? (link.nav && known.typeOf(config.name, link.nav))
      if (!other || !known.entity(other)) continue
      const isAdded = link.many && link.withMany ? addJoin(model, config.name, other, link, known) : addLink(model, config.name, other, link, known)
      if (!isAdded) continue
      if (link.nav) answered.add(`${config.name}.${link.nav}`)
      if (link.inverse) answered.add(`${other}.${link.inverse}`)
    }
  }

  // What is left, Entity Framework arranges by itself: a junction table, or a foreign key that no property shows.
  const isOpen = (n: Navigation) => !answered.has(`${n.owner}.${n.name}`)
  for (const n of navigations) {
    if (!isOpen(n) || !configs.has(n.owner) || !configs.has(n.target) || n.foreignKey.length > 0) continue
    const back = navigations.filter((o) => o !== n && o.owner === n.target && o.target === n.owner && isOpen(o))
    const [inverse] = back
    if (back.length > 1 || (!n.many && inverse && !inverse.many)) continue
    const link: LinkConfig = {
      nav: n.name,
      many: n.many,
      withMany: n.many ? inverse?.many === true : true,
      ...(inverse ? { inverse: inverse.name } : {}),
      foreignKey: [],
      references: [],
    }
    if (n.many && inverse && !inverse.many) continue // told from the other side
    const holder = known.entity(n.many ? n.target : n.owner)
    const isShown = holder?.attributes.some((a) => sameName(a.name, `${n.many ? n.owner : n.name}Id`) || (!n.many && sameName(a.name, `${n.target}Id`)))
    if (link.many && link.withMany) {
      if (!addJoin(model, n.owner, n.target, link, known)) continue
    } else if (isShown || !addLink(model, n.owner, n.target, { ...link, required: !n.many && !n.optional }, known)) continue
    answered.add(`${n.owner}.${n.name}`)
    if (inverse) answered.add(`${inverse.owner}.${inverse.name}`)
  }
  return answered
}

function addLink(model: RawModel, owner: string, other: string, link: LinkConfig, known: Known): boolean {
  const dependent = link.many ? other : link.withMany ? owner : link.holder
  if (!dependent) return false
  const principal = dependent === owner ? other : owner
  const holder = known.entity(dependent)!
  /** What the dependent calls the other one: `Manager`, stored in `ManagerId`. */
  const role = (dependent === owner && !link.many ? link.nav : link.inverse) ?? principal
  const columnOf = (name: string) => holder.attributes.find((a) => a.name === name) ?? holder.attributes.find((a) => sameName(a.name, name))
  const names = link.foreignKey.length > 0 ? link.foreignKey : [(columnOf(`${role}Id`) ?? columnOf(`${principal}Id`))?.name ?? `${role}Id`]

  const missing = names.filter((n) => !columnOf(n))
  const key = keyOf(known.entity(principal))
  // A model that is only referred to cannot be given a column from here.
  if (missing.length > 0 && (names.length > 1 || key.length !== 1 || !model.entities.includes(holder))) return false
  for (const n of missing) holder.attributes.push(rawColumn(n, key[0].type, { nullable: link.required !== true }))
  const columns = names.map((n) => columnOf(n)!)
  if (link.required !== undefined && model.entities.includes(holder))
    for (const c of columns) if (!c.isPrimaryKey) holder.attributes[holder.attributes.indexOf(c)] = { ...c, nullable: !link.required }

  const required = names.every((n) => !columnOf(n)!.nullable)
  put(model, {
    dependent,
    principal,
    columns: columns.map((c) => c.name),
    references: link.references,
    onDelete: link.onDelete ?? (required && owner !== other ? "cascade" : "restrict"),
    oneToOne: !link.many && !link.withMany,
    stated: true,
  })
  return true
}

/** Both sides may describe the same relationship. The one that says what happens on delete knows more, and that is written on one side only. */
function put(model: RawModel, link: RawLink): void {
  const isSame = (l: RawLink) => l.dependent === link.dependent && l.principal === link.principal && l.columns.join() === link.columns.join()
  if (!model.links.some(isSame)) model.links.push(link)
}

function addJoin(model: RawModel, owner: string, other: string, link: LinkConfig, known: Known): boolean {
  const { name, type, sides = [] } = link.join ?? {}
  if (type && known.entity(type)) {
    for (const side of sides) {
      const principal = side.type ?? (side.nav && known.typeOf(type, side.nav))
      if (principal && known.entity(principal)) addLink(model, type, principal, side, known)
    }
    return true
  }
  const junction = name ?? type ?? [owner, other].sort().join("")
  if (model.entities.some((e) => e.name === junction)) return true
  const ends = [
    { principal: owner, nav: link.inverse },
    { principal: other, nav: link.nav },
  ].map((end, i) => {
    const key = keyOf(known.entity(end.principal))
    const side = owner === other ? sides[i] : sides.find((s) => s.type === end.principal)
    // Without a name for the column, Entity Framework makes one from the list that leads there: `Services` gives `ServicesId`.
    const column = side?.foreignKey[0] ?? `${end.nav ?? end.principal}${key[0]?.name}`
    return { ...end, key, column, onDelete: side?.onDelete ?? ("cascade" as const) }
  })
  if (ends.some((e) => e.key.length !== 1) || ends[0].column === ends[1].column) return false
  const typeOfKey = (e: (typeof ends)[number]): DataType => e.key[0].type
  model.entities.push({
    name: junction,
    joins: [owner, other],
    attributes: ends.map((e) => rawColumn(e.column, typeOfKey(e), { isPrimaryKey: true })),
    uniqueGroups: [],
  })
  for (const e of ends)
    put(model, { dependent: junction, principal: e.principal, columns: [e.column], references: [], onDelete: e.onDelete, oneToOne: false, stated: true })
  return true
}
