import { labelAttribute } from "./linking"
import { snake, words } from "./naming"
import { between, pick, type Random } from "./random"
import type { Attribute, Cell, Entity } from "./types"

const PEOPLE = [
  "John Bello",
  "Mary Okafor",
  "Peter Lindqvist",
  "Amina Yusuf",
  "Daniel Costa",
  "Grace Mensah",
  "Tomás Rivera",
  "Ngozi Eze",
  "Hannah Weiss",
  "Ravi Patel",
  "Lucy Chen",
  "Samuel Ade",
]

/** Realistic names by what the table is about. Order matters only for reading; each word is looked up on its own. */
const NAMES: Record<string, string[]> = {
  department: ["Engineering", "Finance", "Marketing", "Human Resources", "Operations", "Legal"],
  course: ["Mathematics", "Physics", "World History", "Biology", "Computer Science", "Literature"],
  product: ["Desk Lamp", "Wireless Mouse", "Notebook", "Water Bottle", "Backpack", "Headphones", "Coffee Mug", "USB Cable"],
  category: ["Stationery", "Electronics", "Kitchen", "Travel", "Home Office"],
  tag: ["sql", "beginners", "design", "performance", "tutorial", "news"],
  role: ["Developer", "Analyst", "Team Lead", "Designer", "Accountant"],
  project: ["Website Redesign", "Mobile App", "Data Migration", "Payroll Upgrade", "Customer Portal"],
  team: ["Platform", "Growth", "Support", "Research"],
  company: ["Northwind", "Acme Tools", "Blue Harbor", "Kite Labs"],
  country: ["Nigeria", "Portugal", "India", "Canada", "Kenya"],
  city: ["Lagos", "Lisbon", "Pune", "Toronto", "Nairobi"],
  medicine: ["Amoxicillin", "Ibuprofen", "Metformin", "Cetirizine"],
  book: ["The Long Road", "Quiet Rivers", "Data for All", "Night Garden"],
  post: ["Getting started with SQL", "Why indexes matter", "Naming your tables", "Joins, explained"],
  school: ["Hillside School", "Riverside College", "Greenfield Academy"],
}
const PERSON_TABLE = /(user|person|people|employee|student|teacher|customer|patient|doctor|author|member|manager|staff|contact|client|instructor)/
const STREETS = ["12 Marina Road", "8 Hill Street", "41 Park Lane", "5 Station Road", "27 Lake View"]
const SENTENCES = [
  "Follows up on the last request.",
  "Clear and easy to understand.",
  "Needs one more review.",
  "Great explanation, thank you.",
  "Updated after feedback.",
]
const STATUS: Record<string, string[]> = {
  order: ["Paid", "Shipped", "Pending", "Delivered"],
  payment: ["Captured", "Pending", "Refunded"],
  appointment: ["Booked", "Completed", "Cancelled"],
}

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
const pad = (n: number) => String(n).padStart(2, "0")
const nth = <T>(items: T[], i: number, suffix: (item: T, round: number) => T): T =>
  i < items.length ? items[i] : suffix(items[i % items.length], Math.floor(i / items.length) + 1)
const numbered = (item: string, round: number) => `${item} ${round}`

/** A UUID that is easy to compare by eye: the row number is readable at the end. */
export const readableUuid = (entityIndex: number, i: number): string =>
  `${(entityIndex + 1).toString(16).padStart(8, "0")}-0000-4000-8000-${String(i + 1).padStart(12, "0")}`

/** A believable value for a column that is neither a generated key nor a foreign key. */
export function sampleValue(entity: Entity, attribute: Attribute, i: number, random: Random): Cell {
  // Explanations call a record by its label, so that one is always filled in.
  if (attribute.nullable && !attribute.unique && labelAttribute(entity)?.id !== attribute.id && random() < 0.12) return null
  const value = rawValue(entity, attribute, i, random)
  return typeof value === "string" && attribute.length ? value.slice(0, attribute.length) : value
}

function rawValue(entity: Entity, attribute: Attribute, i: number, random: Random): Cell {
  const name = snake(attribute.name)
  const table = snake(entity.name)
  switch (attribute.type) {
    case "int":
    case "bigint":
      return attribute.isPrimaryKey || attribute.unique ? i + 1 : integerFor(name, random)
    case "decimal":
    case "float":
      return attribute.unique ? i + 1.5 : /salary|budget/.test(name) ? between(random, 30, 95) * 1000 : between(random, 5, 240) + pick(random, [0, 0.5, 0.99])
    case "boolean":
      return random() < 0.7
    case "date":
      return `2026-${pad(between(random, 1, 12))}-${pad(between(random, 1, 28))}`
    case "datetime":
      return `2026-${pad(between(random, 1, 12))}-${pad(between(random, 1, 28))} ${pad(between(random, 8, 17))}:${pick(random, ["00", "15", "30", "45"])}`
    case "json":
      return '{"note":"sample"}'
    case "binary":
      return `\\x89504e47${(i % 256).toString(16).padStart(2, "0")}` // how a PNG picture starts
    case "uuid":
      return readableUuid(0, i)
    default:
      return textFor(name, table, attribute, i, random)
  }
}

function integerFor(name: string, random: Random): number {
  if (/year/.test(name)) return between(random, 2019, 2026)
  if (/age/.test(name)) return between(random, 18, 64)
  if (/quantity|qty|count/.test(name)) return between(random, 1, 5)
  if (/credit|rating|score|grade|level/.test(name)) return between(random, 1, 5)
  return between(random, 1, 100)
}

function textFor(name: string, table: string, attribute: Attribute, i: number, random: Random): string {
  const person = nth(PEOPLE, i, numbered)
  const known = [...words(table)].reverse().find((w) => NAMES[w])
  if (/email/.test(name)) return `${slug(person).replace(/-/g, ".")}@example.com`
  if (/(^|_)first_?name/.test(name)) return person.split(" ")[0]
  if (/(^|_)(last|sur)_?name/.test(name)) return person.split(" ").slice(1).join(" ")
  if (/user_?name|login|handle/.test(name)) return slug(person).replace(/-/g, "")
  if (/phone|mobile/.test(name)) return `+1 555 01${pad(i + 10)}`
  if (/address|street/.test(name)) return nth(STREETS, i, numbered)
  if (/city/.test(name)) return nth(NAMES.city, i, numbered)
  if (/country/.test(name)) return nth(NAMES.country, i, numbered)
  if (/status|state/.test(name)) return pick(random, STATUS[table] ?? ["Active", "Pending", "Closed"])
  if (/method/.test(name)) return pick(random, ["Card", "Bank transfer", "Cash"])
  if (/grade/.test(name)) return pick(random, ["A", "B", "C"])
  if (/code|sku|number|reference/.test(name)) return `${table.slice(0, 3).toUpperCase()}-${100 + i + 1}`
  if (/slug/.test(name)) return slug(nth(known ? NAMES[known] : ["item"], i, numbered))
  if (/url|website|avatar|image/.test(name)) return `https://example.com/${table}/${i + 1}`
  if (/dosage/.test(name)) return pick(random, ["1 tablet daily", "2 tablets daily", "5 ml at night"])
  if (/name|title|label/.test(name))
    return PERSON_TABLE.test(table) && !/title/.test(name)
      ? person
      : nth(known ? NAMES[known] : [words(table).join(" ")], i, numbered).replace(/^./, (c) => c.toUpperCase())
  if (/bio|description|body|content|text|comment|note|message|summary/.test(name)) return nth(SENTENCES, attribute.unique ? i : between(random, 0, 4), numbered)
  return `${words(attribute.name).join(" ")} ${i + 1}`
}
