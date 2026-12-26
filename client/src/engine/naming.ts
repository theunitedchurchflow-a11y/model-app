import type { Entity } from "./types"

const IRREGULAR: Record<string, string> = {
  person: "people",
  child: "children",
  man: "men",
  woman: "women",
  mouse: "mice",
  staff: "staff",
  data: "data",
  news: "news",
  series: "series",
}

/** Keeps the answers for names seen before, because checking a large model compares every column with every table. */
function remembered(make: (name: string) => string): (name: string) => string {
  const known = new Map<string, string>()
  return (name) => {
    let made = known.get(name)
    if (made === undefined) {
      made = make(name)
      if (known.size >= 5000) known.clear()
      known.set(name, made)
    }
    return made
  }
}

const matchCase = (from: string, to: string) => (from[0] === from[0]?.toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to)

/** Pluralises the last word: `OrderItem` → `OrderItems`, `Category` → `Categories`. */
export const plural = remembered((name) => {
  const split = /^(.*?)([A-Za-z][a-z]*)$/.exec(name)
  if (!split) return `${name}s`
  const [, head, last] = split
  const irregular = IRREGULAR[last.toLowerCase()]
  if (irregular) return head + matchCase(last, irregular)
  if (/[^aeiou]y$/i.test(last)) return head + last.slice(0, -1) + "ies"
  if (/(s|x|z|ch|sh)$/i.test(last)) return `${name}es`
  return `${name}s`
})

export const singular = remembered((name) => {
  const found = Object.entries(IRREGULAR).find(([, p]) => p === name.toLowerCase())
  if (found) return matchCase(name, found[0])
  if (/ies$/i.test(name) && name.length > 4) return name.slice(0, -3) + "y"
  if (/(ses|xes|zes|ches|shes)$/i.test(name)) return name.slice(0, -2)
  if (/[^su]s$/i.test(name)) return name.slice(0, -1)
  return name
})

export const words = (name: string): string[] =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)

const cap = (w: string) => w[0].toUpperCase() + w.slice(1).toLowerCase()

export function pascal(name: string): string {
  const text = words(name).map(cap).join("")
  return /^\d/.test(text) || !text ? `_${text}` : text
}
export function camel(name: string): string {
  const p = pascal(name)
  return p[0].toLowerCase() + p.slice(1)
}
export const snake = remembered((name) =>
  words(name)
    .map((w) => w.toLowerCase())
    .join("_"),
)

/** `StudentCourse` → "student course", for sentences. */
export const human = (name: string): string => words(name).join(" ").toLowerCase()

export const article = (word: string): string => (/^[aeiou]/i.test(word) && !/^(uni|use|eu|one)/i.test(word) ? "an" : "a")

/** Compares names the way people do: `department_id`, `departmentId` and `DepartmentID` are the same column. */
export const sameName = (a: string, b: string): boolean => snake(a) === snake(b)

export type NameStyle = "pascal" | "camel" | "snake"

export function styleOf(entity: Entity): NameStyle {
  const names = entity.attributes.map((a) => a.name)
  if (names.some((n) => n.includes("_"))) return "snake"
  if (names.some((n) => /^[A-Z]/.test(n))) return "pascal"
  if (names.some((n) => /^[a-z]+[A-Z]/.test(n)) || (names.length > 0 && names.every((n) => /^[a-z]/.test(n))))
    return /^[a-z_]+$/.test(entity.name) ? "snake" : "camel"
  return "pascal"
}

export const inStyle = (name: string, style: NameStyle): string => (style === "snake" ? snake(name) : style === "camel" ? camel(name) : pascal(name))

/** `DepartmentId` → `Department`; returns null when the name does not end in an id-like word. */
export function stripId(name: string): string | null {
  const parts = words(name)
  if (parts.length < 2 || !/^(id|key|uuid|fk)$/i.test(parts[parts.length - 1])) return null
  return parts.slice(0, -1).map(cap).join("")
}

/** What a required or optional link means, as a sentence. */
export function requiredHint(parentName: string, childName: string, required: boolean): string {
  const [parent, child] = [human(parentName), human(childName)]
  if (required) return `Every ${child} must have ${article(parent)} ${parent}.`
  return `${article(child) === "an" ? "An" : "A"} ${child} can exist without ${article(parent)} ${parent}.`
}
