import { primaryKey } from "../model"
import { article, camel, human, pascal, plural } from "../naming"
import type { Attribute, Cell, Entity } from "../types"
import {
  Code,
  deleteEffect,
  editableColumns,
  exampleValue,
  hexOf,
  moveTarget,
  clashNote,
  isGenerated,
  linksFrom,
  linksTo,
  uniqueSets,
  variables,
  type CodeFile,
  type Link,
  type Scope,
} from "./common"
import { createTables } from "./sql"

const TYPES: Record<Attribute["type"], (a: Attribute) => [string, string]> = {
  int: () => ["Int", ""],
  bigint: () => ["BigInt", ""],
  uuid: () => ["String", "@db.Uuid"],
  string: (a) => ["String", `@db.VarChar(${a.length ?? 255})`],
  text: () => ["String", ""],
  decimal: () => ["Decimal", "@db.Decimal(12, 2)"],
  float: () => ["Float", ""],
  boolean: () => ["Boolean", ""],
  date: () => ["DateTime", "@db.Date"],
  datetime: () => ["DateTime", ""],
  json: () => ["Json", ""],
  binary: () => ["Bytes", ""],
}
const DELETE = { cascade: "Cascade", restrict: "Restrict", "set-null": "SetNull" } as const

const model = (e: Entity) => pascal(e.name)
const accessor = (e: Entity) => `prisma.${camel(e.name)}`

export function generatePrisma(scope: Scope): CodeFile[] {
  const files = [schema(scope), config(), migration(scope)]
  if (scope.focus) files.push(usage(scope))
  return files
}

function schema(scope: Scope): CodeFile {
  const code = new Code()
  code
    .add("generator client {", "Tells Prisma to generate a typed client from this file.")
    .add('  provider = "prisma-client"')
    .add('  output   = "./generated/prisma"')
    .add("}")
  code.gap().add("datasource db {").add('  provider = "postgresql"').add("}")
  for (const e of scope.entities) modelBlock(scope, code, e)
  return code.file("schema.prisma", "prisma", "Models and relationships in Prisma’s own language.")
}

/** Prisma needs a name when it could not tell two relations apart. */
const relationName = (scope: Scope, l: Link): string =>
  scope.links.filter((o) => [o.principal.id, o.dependent.id].sort().join() === [l.principal.id, l.dependent.id].sort().join()).length > 1 || l.self
    ? `"${model(l.dependent)}${l.nav.reference}"`
    : ""

function modelBlock(scope: Scope, code: Code, e: Entity): void {
  const key = primaryKey(e)
  const [from, to] = [linksFrom(scope, e), linksTo(scope, e)]
  code.gap().add(`model ${model(e)} {`, `Becomes the ${model(e)} table, and ${accessor(e)} in code.`)
  const rows: { cells: [string, string, string]; note?: string }[] = e.attributes.map((a) => {
    const [type, native] = TYPES[a.type](a)
    const generated = isGenerated(scope, e, a)
    const link = from.find((l) => l.pairs.some((p) => p.fk.id === a.id))
    const attributes = [
      a.isPrimaryKey && key.length === 1 ? "@id" : "",
      generated ? (a.type === "uuid" ? "@default(uuid())" : "@default(autoincrement())") : "",
      a.unique && !(a.isPrimaryKey && key.length === 1) ? "@unique" : "",
      native,
    ]
    const note = link
      ? `Foreign key: a real column that stores the ${human(link.principal.name)}’s key.${link.r.kind === "one-to-one" && a.unique ? " @unique makes the relationship one-to-one." : ""}`
      : a.isPrimaryKey && key.length === 1
        ? "Primary key."
        : undefined
    return { cells: [camel(a.name), `${type}${a.nullable ? "?" : ""}`, attributes.filter(Boolean).join(" ")], note }
  })
  for (const l of from) {
    const name = relationName(scope, l)
    rows.push({
      cells: [
        camel(l.nav.reference),
        `${model(l.principal)}${l.required ? "" : "?"}`,
        `@relation(${name ? `${name}, ` : ""}fields: [${l.pairs.map((p) => camel(p.fk.name)).join(", ")}], references: [${l.pairs.map((p) => camel(p.pk.name)).join(", ")}], onDelete: ${DELETE[l.r.onDelete]})`,
      ],
      note: `Relation field, not a column. fields is the foreign key here, references is the key in ${model(l.principal)}. ${deleteEffect(l)}`,
    })
  }
  for (const l of to) {
    const name = relationName(scope, l)
    rows.push({
      cells: [camel(l.nav.inverse), `${model(l.dependent)}${l.r.kind === "one-to-one" ? "?" : "[]"}`, name ? `@relation(${name})` : ""],
      note: l.r.kind === "one-to-one" ? "The other side. Optional, because the related row may not exist." : "The other side: a list. It adds no column.",
    })
  }
  const [w1, w2] = [0, 1].map((i) => Math.max(0, ...rows.map((r) => r.cells[i].length)))
  for (const r of rows) code.add(`  ${r.cells[0].padEnd(w1)} ${r.cells[1].padEnd(w2)} ${r.cells[2]}`.trimEnd(), r.note)
  const list = (columns: Attribute[]) => columns.map((a) => camel(a.name)).join(", ")
  if (key.length > 1) code.gap().add(`  @@id([${list(key)}])`, "Composite primary key.")
  for (const u of uniqueSets(e).filter((x) => x.length > 1)) code.gap().add(`  @@unique([${list(u)}])`, "Unique together.")
  for (const l of from.filter((x) => x.r.kind === "one-to-many" && key[0]?.id !== x.pairs[0].fk.id))
    code.gap().add(`  @@index([${list(l.pairs.map((p) => p.fk))}])`, "Makes looking up related rows fast.")
  code.add("}")
}

function config(): CodeFile {
  const code = new Code()
  code.add('import "dotenv/config";').add('import { defineConfig, env } from "prisma/config";').gap()
  code
    .add("export default defineConfig({")
    .add('  schema: "schema.prisma",')
    .add('  datasource: { url: env("DATABASE_URL") },', "The connection string stays in .env, never in code.")
    .add("});")
  return code.file("prisma.config.ts", "typescript", "Where Prisma finds the schema and the database.")
}

function migration(scope: Scope): CodeFile {
  const code = new Code()
  code.add("-- npx prisma migrate dev --name init", "Writes a migration from the schema and applies it to your development database.")
  code.add("-- npx prisma generate", "Generates the typed client.")
  code.add("-- The migration creates tables like these (PostgreSQL):")
  createTables(scope, { table: (e) => `"${model(e)}"`, column: (a) => `"${camel(a.name)}"` }, code)
  return code.file("migration.sql", "sql", "The commands to run, and the tables the migration creates.")
}

function value(a: Attribute, v: Cell): string {
  if (v === null) return "null"
  if (a.type === "bigint") return `${v}n`
  if (a.type === "date" || a.type === "datetime") return `new Date(${JSON.stringify(v)})`
  if (a.type === "json") return "{}"
  if (a.type === "binary") return `Buffer.from("${hexOf(v)}", "hex")`
  return typeof v === "string" ? JSON.stringify(v) : String(v)
}

const cell = (scope: Scope, e: Entity, a: Attribute, index = 0) => value(a, exampleValue(scope.doc, e, a, scope.doc.records[e.id]?.[index]))

const fields = (scope: Scope, e: Entity, index = 0) =>
  editableColumns(scope, e)
    .filter((a) => !a.nullable)
    .map((a) => `${camel(a.name)}: ${cell(scope, e, a, index)}`)

const keysOf = (scope: Scope, l: Link, index = 0) => l.pairs.map((p) => `${camel(p.fk.name)}: ${cell(scope, l.principal, p.pk, index)}`)

/** Prisma names a composite key after its columns: `studentId_courseId`. */
function where(scope: Scope, e: Entity, index = 0): string {
  const key = primaryKey(e)
  const inner = `{ ${key.map((a) => `${camel(a.name)}: ${cell(scope, e, a, index)}`).join(", ")} }`
  return key.length > 1 ? `{ ${key.map((a) => camel(a.name)).join("_")}: ${inner} }` : inner
}

function usage(scope: Scope): CodeFile {
  const code = new Code()
  code.add('import { PrismaPg } from "@prisma/adapter-pg";').add('import { PrismaClient } from "./generated/prisma/client";').gap()
  code
    .add("const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });")
    .add("const prisma = new PrismaClient({ adapter });", "One client serves the whole application.")
  const focus = scope.focus!
  if (focus.kind === "many") manyUsage(scope, code, focus.near, focus.far)
  else linkUsage(scope, code, focus.link)
  return code.file("usage.ts", "typescript", "Creating, reading, updating and deleting related records.")
}

function linkUsage(scope: Scope, code: Code, l: Link): void {
  const { principal, dependent } = l
  const [reference, inverse] = [camel(l.nav.reference), camel(l.nav.inverse)]
  const others = linksFrom(scope, dependent).filter((o) => o !== l && o.required)
  const child = [...fields(scope, dependent, 1), ...others.flatMap((o) => keysOf(scope, o))].join(", ")
  code.gap().add("// Create a parent and a child together")
  code.add(`await ${accessor(principal)}.create({`).add("  data: {")
  if (fields(scope, principal).length > 0) code.add(`    ${fields(scope, principal).join(", ")},`)
  code
    .add(
      `    ${inverse}: { create: ${child ? `{ ${child} }` : "{}"} },`,
      `A nested write: Prisma inserts the ${human(principal.name)} first and puts its key into ${l.pairs.map((p) => camel(p.fk.name)).join(" and ")}.`,
    )
    .add("  },")
    .add("});")
  code.gap().add("// Read children with their parent")
  code.add(
    `const ${variables(dependent.name)} = await ${accessor(dependent)}.findMany({ include: { ${reference}: true } });`,
    "include loads the related record in the same call.",
  )
  code.gap().add(`// Read parents with their ${l.r.kind === "one-to-one" ? "child" : "children"}`)
  const name = variables(principal.name)
  code.add(
    `const ${name === variables(dependent.name) ? `${name}With${pascal(inverse)}` : name} = await ${accessor(principal)}.findMany({ include: { ${inverse}: true } });`,
    `Without include, ${inverse} is not in the result at all.`,
  )
  const { index, clashes } = moveTarget(scope.doc, l, scope.doc.records[dependent.id]?.[0])
  code.gap().add("// Move a child to another parent")
  code
    .add(`await ${accessor(dependent)}.update({`)
    .add(`  where: ${where(scope, dependent)},`)
    .add(`  data: { ${reference}: { connect: ${where(scope, principal, index)} } },`, `connect changes only the foreign key.${clashNote(clashes)}`)
    .add("});")
  code
    .gap()
    .add("// Delete a parent")
    .add(`await ${accessor(principal)}.delete({ where: ${where(scope, principal)} });`, deleteEffect(l))
}

function manyUsage(scope: Scope, code: Code, near: Link, far: Link): void {
  const [left, right, junction] = [near.principal, far.principal, near.dependent]
  const keys = [...keysOf(scope, near), ...keysOf(scope, far)].join(", ")
  code.gap().add(`// Link ${article(human(left.name))} ${human(left.name)} to ${article(human(right.name))} ${human(right.name)}`)
  code.add(`await ${accessor(junction)}.create({ data: { ${[keys, ...fields(scope, junction)].join(", ")} } });`, "The link is one row in the junction table.")
  code.gap().add(`// Read ${human(plural(left.name))} with their ${human(plural(right.name))}`)
  code
    .add(`const ${variables(left.name)} = await ${accessor(left)}.findMany({`)
    .add(
      `  include: { ${camel(near.nav.inverse)}: { include: { ${camel(far.nav.reference)}: true } } },`,
      `Two hops: first the junction rows, then the ${human(right.name)} each one names.`,
    )
    .add("});")
  code.gap().add(`// List one ${human(left.name)}’s ${human(plural(right.name))}`)
  code
    .add(`const linked = await ${accessor(right)}.findMany({`)
    .add(`  where: { ${camel(far.nav.inverse)}: { some: { ${keysOf(scope, near).join(", ")} } } },`, "some means: at least one junction row matches.")
    .add("});")
  code
    .gap()
    .add("// Remove the link and keep both records")
    .add(`await ${accessor(junction)}.deleteMany({ where: { ${keys} } });`, "Only the junction row is deleted.")
  code
    .gap()
    .add(`// Delete ${article(human(left.name))} ${human(left.name)}`)
    .add(`await ${accessor(left)}.delete({ where: ${where(scope, left)} });`, deleteEffect(near))
}
