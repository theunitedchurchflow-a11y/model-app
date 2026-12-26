import { primaryKey } from "../model"
import { article, camel, human, pascal, plural, snake } from "../naming"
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
  variable,
  variables,
  type CodeFile,
  type Link,
  type Scope,
} from "./common"
import { createTables } from "./sql"

const COLUMN: Record<Attribute["type"], { db: string; ts: string }> = {
  int: { db: "int", ts: "number" },
  bigint: { db: "bigint", ts: "string" },
  uuid: { db: "uuid", ts: "string" },
  string: { db: "varchar", ts: "string" },
  text: { db: "text", ts: "string" },
  decimal: { db: "decimal", ts: "string" },
  float: { db: "double precision", ts: "number" },
  boolean: { db: "boolean", ts: "boolean" },
  date: { db: "date", ts: "string" },
  datetime: { db: "timestamp", ts: "Date" },
  json: { db: "jsonb", ts: "Record<string, unknown>" },
  binary: { db: "bytea", ts: "Buffer" },
}
const DELETE = { cascade: "CASCADE", restrict: "RESTRICT", "set-null": "SET NULL" } as const

const cls = (e: Entity) => pascal(e.name)
const nav = (name: string) => camel(name)
const arrow = (e: Entity) => variable(e.name)

export function generateTypeOrm(scope: Scope): CodeFile[] {
  const files = scope.entities.map((e) => entityClass(scope, e))
  files.push(migration(scope))
  if (scope.focus) files.push(usage(scope))
  return files
}

function columnDecorator(scope: Scope, entity: Entity, a: Attribute): { text: string; note?: string } {
  const type = COLUMN[a.type]
  if (a.isPrimaryKey) {
    if (isGenerated(scope, entity, a))
      return {
        text:
          a.type === "uuid"
            ? '@PrimaryGeneratedColumn("uuid")'
            : a.type === "bigint"
              ? '@PrimaryGeneratedColumn({ type: "bigint" })'
              : "@PrimaryGeneratedColumn()",
        note: "Primary key. The database creates the value.",
      }
    return {
      text: `@PrimaryColumn({ type: "${type.db}"${a.type === "string" ? `, length: ${a.length ?? 255}` : ""} })`,
      note: primaryKey(entity).length > 1 ? "One part of the composite primary key." : "Primary key. You supply the value.",
    }
  }
  const options = [
    `type: "${type.db}"`,
    a.type === "string" ? `length: ${a.length ?? 255}` : "",
    a.type === "decimal" ? "precision: 12, scale: 2" : "",
    a.nullable ? "nullable: true" : "",
    a.unique ? "unique: true" : "",
  ].filter(Boolean)
  return { text: `@Column({ ${options.join(", ")} })`, ...(a.type === "decimal" ? { note: "Decimals arrive as strings, so that no digits are lost." } : {}) }
}

function entityClass(scope: Scope, entity: Entity): CodeFile {
  const code = new Code()
  const [from, to] = [linksFrom(scope, entity), linksTo(scope, entity)]
  const body = new Code()
  for (const a of entity.attributes) {
    const d = columnDecorator(scope, entity, a)
    const link = from.find((l) => l.pairs.some((p) => p.fk.id === a.id))
    body.gap().add(`  ${d.text}`, d.note)
    body.add(
      `  ${camel(a.name)}!: ${COLUMN[a.type].ts}${a.nullable ? " | null" : ""};`,
      link ? `Foreign key: holds the key of the related ${cls(link.principal)}.` : undefined,
    )
  }
  for (const l of from) {
    const one = l.r.kind === "one-to-one"
    body
      .gap()
      .add(
        `  @${one ? "OneToOne" : "ManyToOne"}(() => ${cls(l.principal)}, (${arrow(l.principal)}) => ${arrow(l.principal)}.${nav(l.nav.inverse)}, { nullable: ${!l.required}, onDelete: "${DELETE[l.r.onDelete]}" })`,
        one
          ? `Each ${human(entity.name)} belongs to one ${human(l.principal.name)}. ${deleteEffect(l)}`
          : `Many ${human(plural(entity.name))} can point to one ${human(l.principal.name)}. ${deleteEffect(l)}`,
      )
    const columns = l.pairs.map((p) => `{ name: "${camel(p.fk.name)}", referencedColumnName: "${camel(p.pk.name)}" }`)
    body.add(
      `  @JoinColumn(${columns.length === 1 ? columns[0] : `[${columns.join(", ")}]`})`,
      `Goes on the side that stores the foreign key.${one ? " TypeORM adds the unique rule for one-to-one." : ""}`,
    )
    body.add(
      `  ${nav(l.nav.reference)}!: ${cls(l.principal)}${l.required ? "" : " | null"};`,
      "The related object. It is filled only when you ask for the relation.",
    )
  }
  for (const l of to) {
    const one = l.r.kind === "one-to-one"
    body
      .gap()
      .add(
        `  @${one ? "OneToOne" : "OneToMany"}(() => ${cls(l.dependent)}, (${arrow(l.dependent)}) => ${arrow(l.dependent)}.${nav(l.nav.reference)})`,
        `The other side of ${cls(l.dependent)}.${nav(l.nav.reference)}. It adds no column here.`,
      )
    body.add(`  ${nav(l.nav.inverse)}!: ${cls(l.dependent)}${one ? " | null" : "[]"};`)
  }
  const used = [
    "Entity",
    ...new Set([...body.lines.flatMap((x) => /^ {2}@(\w+)/.exec(x.text)?.[1] ?? []), ...(entity.uniqueGroups.length > 0 ? ["Unique"] : [])]),
  ]
  code.add(`import { ${used.join(", ")} } from "typeorm";`)
  for (const other of new Set([...from.map((l) => l.principal), ...to.map((l) => l.dependent)]))
    if (other.id !== entity.id) code.add(`import { ${cls(other)} } from "./${cls(other)}";`)
  code.gap()
  for (const g of entity.uniqueGroups)
    code.add(
      `@Unique([${entity.attributes
        .filter((a) => g.includes(a.id))
        .map((a) => `"${camel(a.name)}"`)
        .join(", ")}])`,
      "This combination may appear only once.",
    )
  code.add("@Entity()", "Maps this class to a table.").add(`export class ${cls(entity)} {`)
  code.lines.push(...body.lines)
  return { ...code.add("}").file(`${cls(entity)}.ts`, "typescript", `The ${cls(entity)} entity.`), modelId: entity.id }
}

function migration(scope: Scope): CodeFile {
  const code = new Code()
  code.add(
    "-- npx typeorm migration:generate ./migrations/InitialCreate -d ./data-source.js",
    "Compares your entities with the database and writes a migration.",
  )
  code.add("-- npx typeorm migration:run -d ./data-source.js", "Applies the migrations that have not run yet.")
  code.add("-- The migration creates tables like these (PostgreSQL):")
  createTables(scope, { table: (e) => `"${snake(e.name)}"`, column: (a) => `"${camel(a.name)}"` }, code)
  return code.file("migration.sql", "sql", "The commands to run, and the tables the migration creates.")
}

function tsValue(a: Attribute, value: Cell): string {
  if (value === null) return "null"
  if (a.type === "datetime") return `new Date(${JSON.stringify(value)})`
  if (a.type === "json") return "{}"
  if (a.type === "binary") return `Buffer.from("${hexOf(value)}", "hex")`
  if (COLUMN[a.type].ts === "string") return JSON.stringify(String(value))
  return String(value)
}

const fields = (scope: Scope, e: Entity, index = 0) =>
  editableColumns(scope, e)
    .filter((a) => !a.nullable)
    .map((a) => `${camel(a.name)}: ${tsValue(a, exampleValue(scope.doc, e, a, scope.doc.records[e.id]?.[index]))}`)

const where = (scope: Scope, e: Entity, index = 0) =>
  `{ ${primaryKey(e)
    .map((a) => `${camel(a.name)}: ${tsValue(a, exampleValue(scope.doc, e, a, scope.doc.records[e.id]?.[index]))}`)
    .join(", ")} }`

/** Foreign key columns set from the parent's sample key. */
const keysOf = (scope: Scope, l: Link, index = 0) =>
  l.pairs.map((p) => `${camel(p.fk.name)}: ${tsValue(p.pk, exampleValue(scope.doc, l.principal, p.pk, scope.doc.records[l.principal.id]?.[index]))}`)

function usage(scope: Scope): CodeFile {
  const code = new Code()
  const focus = scope.focus!
  const classes = focus.kind === "many" ? [focus.near.principal, focus.junction] : [focus.link.principal, focus.link.dependent]
  code.add('import { dataSource } from "./data-source";')
  for (const e of new Set(classes)) code.add(`import { ${cls(e)} } from "./${cls(e)}";`)
  code.gap()
  for (const e of new Set(classes))
    code.add(`const ${variable(e.name)}Repo = dataSource.getRepository(${cls(e)});`, e === classes[0] ? "A repository reads and writes one entity." : undefined)
  if (focus.kind === "many") manyUsage(scope, code, focus.near, focus.far)
  else linkUsage(scope, code, focus.link)
  return code.file("usage.ts", "typescript", "Creating, reading, updating and deleting related records.")
}

function linkUsage(scope: Scope, code: Code, l: Link): void {
  const { principal, dependent } = l
  const [parentRepo, childRepo] = [`${variable(principal.name)}Repo`, `${variable(dependent.name)}Repo`]
  const [reference, inverse] = [nav(l.nav.reference), nav(l.nav.inverse)]
  const parent = l.self ? variable(reference) : variable(principal.name)
  const others = linksFrom(scope, dependent).filter((o) => o !== l && o.required)
  code.gap().add("// Create a parent, then a child that points to it")
  code.add(`const ${parent} = await ${parentRepo}.save({ ${fields(scope, principal).join(", ")} });`, "Saved first, because the child needs its key.")
  code.add(
    `await ${childRepo}.save({ ${[...fields(scope, dependent, 1), ...others.flatMap((o) => keysOf(scope, o)), `${reference}: ${parent}`].join(", ")} });`,
    `TypeORM writes the key into ${l.pairs.map((p) => camel(p.fk.name)).join(" and ")}.`,
  )
  code.gap().add("// Read children with their parent")
  code.add(
    `const ${variables(dependent.name)} = await ${childRepo}.find({ relations: { ${reference}: true } });`,
    "relations is eager loading: it adds a LEFT JOIN.",
  )
  code.gap().add(`// Read parents with their ${l.r.kind === "one-to-one" ? "child" : "children"}`)
  const name = variables(principal.name)
  code.add(
    `const ${name === variables(dependent.name) ? `${name}With${pascal(inverse)}` : name} = await ${parentRepo}.find({ relations: { ${inverse}: true } });`,
    `Without relations, ${inverse} would be undefined.`,
  )
  const { index, clashes } = moveTarget(scope.doc, l, scope.doc.records[dependent.id]?.[0])
  code.gap().add("// Move a child to another parent")
  code.add(
    `await ${childRepo}.update(${where(scope, dependent)}, { ${keysOf(scope, l, index).join(", ")} });`,
    `Only the foreign key changes.${clashNote(clashes)}`,
  )
  code
    .gap()
    .add("// Delete a parent")
    .add(`await ${parentRepo}.delete(${where(scope, principal)});`, deleteEffect(l))
}

function manyUsage(scope: Scope, code: Code, near: Link, far: Link): void {
  const [left, right, junction] = [near.principal, far.principal, near.dependent]
  const [leftRepo, linkRepo] = [`${variable(left.name)}Repo`, `${variable(junction.name)}Repo`]
  const keys = [...keysOf(scope, near), ...keysOf(scope, far)]
  code.gap().add(`// Link ${article(human(left.name))} ${human(left.name)} to ${article(human(right.name))} ${human(right.name)}`)
  code.add(`await ${linkRepo}.save({ ${[...keys, ...fields(scope, junction)].join(", ")} });`, "The link is one row in the junction table.")
  code.gap().add(`// Read ${human(plural(left.name))} with their ${human(plural(right.name))}`)
  code
    .add(`const ${variables(left.name)} = await ${leftRepo}.find({`)
    .add(
      `  relations: { ${nav(near.nav.inverse)}: { ${nav(far.nav.reference)}: true } },`,
      `Two hops: first the junction rows, then the ${human(right.name)} each one names.`,
    )
    .add("});")
  code.gap().add(`// List one ${human(left.name)}’s ${human(plural(right.name))}`)
  code
    .add(`const links = await ${linkRepo}.find({ where: { ${keysOf(scope, near).join(", ")} }, relations: { ${nav(far.nav.reference)}: true } });`)
    .add(`const linked = links.map((link) => link.${nav(far.nav.reference)});`)
  code
    .gap()
    .add("// Remove the link and keep both records")
    .add(`await ${linkRepo}.delete({ ${keys.join(", ")} });`, "Only the junction row is deleted.")
  code
    .gap()
    .add(`// Delete ${article(human(left.name))} ${human(left.name)}`)
    .add(`await ${leftRepo}.delete(${where(scope, left)});`, deleteEffect(near))
}
