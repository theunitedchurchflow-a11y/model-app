import { primaryKey } from "../model"
import { article, human, pascal, plural } from "../naming"
import type { Attribute, Cell, Entity } from "../types"
import {
  Code,
  deleteEffect,
  editableColumns,
  exampleValue,
  hexOf,
  moveTarget,
  clashNote,
  linksFrom,
  linksTo,
  uniqueSets,
  variable,
  variables,
  type CodeFile,
  type Link,
  type Scope,
} from "./common"
import { createTables } from "./sql"

const TYPES: Record<Attribute["type"], string> = {
  int: "int",
  bigint: "long",
  uuid: "Guid",
  string: "string",
  text: "string",
  decimal: "decimal",
  float: "double",
  boolean: "bool",
  date: "DateOnly",
  datetime: "DateTime",
  json: "string",
  binary: "byte[]",
}

/** A C# member may not share its class's name. */
const prop = (entity: Entity, a: Attribute): string => (pascal(a.name) === pascal(entity.name) ? `${pascal(a.name)}Value` : pascal(a.name))
const cls = (e: Entity) => pascal(e.name)
const dbSet = (e: Entity) => pascal(plural(e.name))
const isText = (a: Attribute) => TYPES[a.type] === "string"

export function generateEfCore(scope: Scope): CodeFile[] {
  const files = scope.entities.map((e) => entityClass(scope, e))
  files.push(dbContext(scope), migration(scope))
  if (scope.focus) files.push(usage(scope))
  return files
}

/** `(e => e.A)` or `(e => new { e.A, e.B })` */
const keyLambda = (entity: Entity, columns: Attribute[]) =>
  columns.length === 1 ? `e => e.${prop(entity, columns[0])}` : `e => new { ${columns.map((c) => `e.${prop(entity, c)}`).join(", ")} }`
const nameofs = (entity: Entity, columns: Attribute[]) => columns.map((c) => `nameof(${prop(entity, c)})`)

/** Needed only when EF Core could not tell which property pairs with which. */
const needsInverse = (scope: Scope, l: Link) =>
  l.self || scope.links.filter((o) => o.principal.id === l.principal.id && o.dependent.id === l.dependent.id).length > 1

function entityClass(scope: Scope, entity: Entity): CodeFile {
  const code = new Code()
  const key = primaryKey(entity)
  const uniques = uniqueSets(entity)
  const from = linksFrom(scope, entity)
  const usesEf = key.length > 1 || uniques.length > 0
  code.add("using System.ComponentModel.DataAnnotations;").add("using System.ComponentModel.DataAnnotations.Schema;")
  if (usesEf) code.add("using Microsoft.EntityFrameworkCore;")
  code.gap()
  if (key.length > 1) code.add(`[PrimaryKey(${nameofs(entity, key).join(", ")})]`, "Composite primary key: the combination identifies the row.")
  for (const u of uniques)
    code.add(
      `[Index(${nameofs(entity, u).join(", ")}, IsUnique = true)]`,
      u.length === 1 && from.some((l) => l.r.kind === "one-to-one" && l.pairs.some((p) => p.fk.id === u[0].id))
        ? "A unique foreign key is what makes this one-to-one."
        : "The database refuses duplicate values.",
    )
  code.add(`public class ${cls(entity)}`, `Each ${cls(entity)} object is one row of the table.`).add("{")

  for (const a of entity.attributes) {
    if (a.isPrimaryKey && key.length === 1) code.add("    [Key]", "Marks the primary key. EF Core would also recognise the name Id by itself.")
    if (a.type === "string") code.add(`    [MaxLength(${a.length ?? 255})]`)
    if (a.type === "decimal") code.add("    [Precision(12, 2)]")
    const link = from.find((l) => l.pairs.some((p) => p.fk.id === a.id))
    const start = a.nullable ? "" : isText(a) ? " = string.Empty;" : a.type === "binary" ? " = [];" : ""
    code.add(
      `    public ${TYPES[a.type]}${a.nullable ? "?" : ""} ${prop(entity, a)} { get; set; }${start}`,
      link
        ? `Foreign key: the ${prop(link.principal, link.pairs.find((p) => p.fk.id === a.id)!.pk)} of the related ${cls(link.principal)}.${a.nullable ? " The ? makes the relationship optional." : ""}`
        : undefined,
    )
    code.gap()
  }
  for (const l of from) {
    code.add(
      `    [ForeignKey(${nameofs(
        entity,
        l.pairs.map((p) => p.fk),
      ).join(' + "," + ')})]`,
      `Says which column stores this relationship.`,
    )
    if (needsInverse(scope, l))
      code.add(
        `    [InverseProperty(nameof(${cls(l.principal)}.${l.nav.inverse}))]`,
        `Pairs this with ${cls(l.principal)}.${l.nav.inverse}, because more than one relationship is possible here.`,
      )
    code.add(
      `    public ${cls(l.principal)}${l.required ? "" : "?"} ${l.nav.reference} { get; set; }${l.required ? " = null!;" : ""}`,
      `Navigation property: lets you write ${variable(entity.name)}.${l.nav.reference} instead of looking up the id. It is not a column.`,
    )
    code.gap()
  }
  for (const l of linksTo(scope, entity)) {
    if (needsInverse(scope, l)) code.add(`    [InverseProperty(nameof(${cls(l.dependent)}.${l.nav.reference}))]`)
    if (l.r.kind === "one-to-one")
      code.add(
        `    public ${cls(l.dependent)}? ${l.nav.inverse} { get; set; }`,
        `The one ${human(l.dependent.name)} that points here. It may not exist, so it is nullable.`,
      )
    else
      code.add(
        `    public ICollection<${cls(l.dependent)}> ${l.nav.inverse} { get; set; } = new List<${cls(l.dependent)}>();`,
        `Collection navigation: every ${human(l.dependent.name)} whose foreign key points to this row. It is not a column.`,
      )
    code.gap()
  }
  while (code.lines.at(-1)?.text === "") code.lines.pop()
  if (code.lines.some((x) => x.text.includes("[Precision")) && !usesEf) code.lines.splice(2, 0, { text: "using Microsoft.EntityFrameworkCore;" })
  return { ...code.add("}").file(`${cls(entity)}.cs`, "csharp", `The ${cls(entity)} entity, configured with data annotations.`), modelId: entity.id }
}

const DELETE = { cascade: "Cascade", restrict: "Restrict", "set-null": "SetNull" } as const

function dbContext(scope: Scope): CodeFile {
  const code = new Code()
  code.add("using Microsoft.EntityFrameworkCore;").gap()
  code
    .add("public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)", "The bridge between your classes and the database.")
    .add("{")
  for (const e of scope.entities)
    code.add(`    public DbSet<${cls(e)}> ${dbSet(e)} => Set<${cls(e)}>();`, `Represents the ${dbSet(e)} table. Queries start here.`)
  code
    .gap()
    .add(
      "    protected override void OnModelCreating(ModelBuilder modelBuilder)",
      "The Fluent API. It says the same as the annotations on the classes, so you need only one of the two. If they disagree, this one wins.",
    )
    .add("    {")
  for (const e of scope.entities) {
    const key = primaryKey(e)
    code
      .gap()
      .add(`        modelBuilder.Entity<${cls(e)}>(entity =>`)
      .add("        {")
    if (key.length > 0) code.add(`            entity.HasKey(${keyLambda(e, key)});`, key.length > 1 ? "Composite primary key." : "The primary key.")
    for (const a of e.attributes) {
      if (a.type === "string")
        code.add(`            entity.Property(e => e.${prop(e, a)}).HasMaxLength(${a.length ?? 255})${a.nullable ? "" : ".IsRequired()"};`)
      if (a.type === "decimal") code.add(`            entity.Property(e => e.${prop(e, a)}).HasPrecision(12, 2);`)
    }
    for (const u of uniqueSets(e)) code.add(`            entity.HasIndex(${keyLambda(e, u)}).IsUnique();`)
    code.add("        });")
  }
  for (const l of scope.links) {
    const one = l.r.kind === "one-to-one"
    const keyIsPrimary = primaryKey(l.principal).every((k) => l.pairs.some((p) => p.pk.id === k.id)) && primaryKey(l.principal).length === l.pairs.length
    code.gap().add(`        modelBuilder.Entity<${cls(l.dependent)}>()`, `Configures ${cls(l.dependent)} → ${cls(l.principal)}.`)
    code.add(
      `            .HasOne(e => e.${l.nav.reference})`,
      `Each ${human(l.dependent.name)} has ${l.required ? "one" : "at most one"} ${human(l.nav.reference)}…`,
    )
    code.add(
      `            .${one ? "WithOne" : "WithMany"}(e => e.${l.nav.inverse})`,
      one
        ? `…and each ${human(l.principal.name)} has at most one ${human(l.dependent.name)}.`
        : `…and each ${human(l.principal.name)} can have many ${human(plural(l.dependent.name))}.`,
    )
    code.add(
      `            .HasForeignKey${one ? `<${cls(l.dependent)}>` : ""}(${keyLambda(
        l.dependent,
        l.pairs.map((p) => p.fk),
      )})`,
      `The foreign key is in ${cls(l.dependent)}.`,
    )
    if (!keyIsPrimary)
      code.add(
        `            .HasPrincipalKey${one ? `<${cls(l.principal)}>` : ""}(${keyLambda(
          l.principal,
          l.pairs.map((p) => p.pk),
        )})`,
      )
    code.add(`            .IsRequired(${l.required ? "" : "false"})`).add(`            .OnDelete(DeleteBehavior.${DELETE[l.r.onDelete]});`, deleteEffect(l))
  }
  return code.add("    }").add("}").file("AppDbContext.cs", "csharp", "The database context, with the relationships configured through the Fluent API.")
}

function migration(scope: Scope): CodeFile {
  const code = new Code()
  code.add("-- dotnet ef migrations add InitialCreate", "Compares your classes with the last migration and writes the difference as C#.")
  code.add("-- dotnet ef database update", "Runs the migration against your database.")
  code.add("-- The migration creates tables like these (PostgreSQL):")
  createTables(scope, { table: (e) => `"${dbSet(e)}"`, column: (a) => `"${pascal(a.name)}"` }, code)
  return code.file("Migration.sql", "sql", "The commands to run, and the tables the migration creates.")
}

function csValue(a: Attribute, value: Cell): string {
  if (value === null) return "null"
  const text = String(value)
  switch (a.type) {
    case "uuid":
      return `Guid.Parse("${text}")`
    case "decimal":
      return `${text}m`
    case "bigint":
      return `${text}L`
    case "date":
      return `DateOnly.Parse("${text}")`
    case "datetime":
      return `DateTime.Parse("${text}")`
    case "binary":
      return `Convert.FromHexString("${hexOf(value)}")`
    case "int":
    case "float":
    case "boolean":
      return text
    default:
      return JSON.stringify(text)
  }
}

const initializer = (scope: Scope, e: Entity, index = 0) =>
  editableColumns(scope, e)
    .filter((a) => !a.nullable)
    .map((a) => `${prop(e, a)} = ${csValue(a, exampleValue(scope.doc, e, a, scope.doc.records[e.id]?.[index]))}`)

const find = (scope: Scope, e: Entity, index = 0) =>
  `await db.${dbSet(e)}.FindAsync(${primaryKey(e)
    .map((a) => csValue(a, exampleValue(scope.doc, e, a, scope.doc.records[e.id]?.[index])))
    .join(", ")})`

function usage(scope: Scope): CodeFile {
  const code = new Code()
  code.add("using Microsoft.EntityFrameworkCore;").gap()
  const focus = scope.focus!
  if (focus.kind === "many") manyUsage(scope, code, focus.near, focus.far)
  else linkUsage(scope, code, focus.link)
  return code.file("Usage.cs", "csharp", "Creating, reading, updating and deleting related records.")
}

function linkUsage(scope: Scope, code: Code, l: Link): void {
  const { principal, dependent, nav } = l
  const one = l.r.kind === "one-to-one"
  const parent = l.self ? variable(nav.reference) : variable(principal.name)
  const child = variable(dependent.name) === parent ? `${variable(dependent.name)}Item` : variable(dependent.name)
  const list = variables(dependent.name)
  const others = linksFrom(scope, dependent).filter((o) => o !== l && o.required)
  code.add("// Create a parent and a child together")
  code.add(`var ${parent} = new ${cls(principal)} { ${initializer(scope, principal).join(", ")} };`)
  code.add(
    `var ${child} = new ${cls(dependent)} { ${[...initializer(scope, dependent, 1), `${nav.reference} = ${parent}`].join(", ")} };`,
    `Setting the navigation property is enough. EF Core copies the new ${human(principal.name)}’s key into ${l.pairs.map((p) => prop(dependent, p.fk)).join(" and ")} when it saves.`,
  )
  for (const o of others)
    code.add(
      `${child}.${o.nav.reference} = ${find(scope, o.principal)} ?? throw new InvalidOperationException();`,
      `${cls(dependent)} also needs ${article(human(o.principal.name))} ${human(o.principal.name)}.`,
    )
  code
    .add(`db.${dbSet(dependent)}.Add(${child});`, `Adds the ${human(dependent.name)}, and the ${human(principal.name)} it refers to.`)
    .add("await db.SaveChangesAsync();", "Runs the INSERT statements in the right order, inside one transaction.")
  code.gap().add("// Read children with their parent")
  code
    .add(`var ${list} = await db.${dbSet(dependent)}`)
    .add(`    .Include(e => e.${nav.reference})`, "Include is eager loading. It adds a JOIN so that the related row arrives in the same query.")
    .add("    .ToListAsync();")
  code.gap().add(`// Read parents with their ${one ? "child" : "children"}`)
  code
    .add(`var ${variables(principal.name) === list ? `${list}With${nav.inverse}` : variables(principal.name)} = await db.${dbSet(principal)}`)
    .add(
      `    .Include(e => e.${nav.inverse})`,
      one ? `Loads the ${human(dependent.name)}, or null if there is none.` : `Without Include, ${nav.inverse} would be empty.`,
    )
    .add("    .ToListAsync();")
  code.gap().add("// Move a child to another parent")
  if (l.pairs.some((p) => p.fk.isPrimaryKey)) {
    code.add(
      `// Not possible for ${article(human(dependent.name))} ${human(dependent.name)}: delete it and add a new one.`,
      "The foreign key is part of the primary key here, and EF Core does not allow a key to change after the row is saved.",
    )
  } else {
    const { index, clashes } = moveTarget(scope.doc, l, scope.doc.records[dependent.id]?.[0])
    code.add(`var moved = ${find(scope, dependent)};`)
    code.add(`var target = ${find(scope, principal, index)};`)
    code
      .add(`moved!.${nav.reference} = target!;`, `Changes ${l.pairs.map((p) => prop(dependent, p.fk)).join(" and ")} on this one row.${clashNote(clashes)}`)
      .add("await db.SaveChangesAsync();")
  }
  code.gap().add("// Delete a parent")
  code
    .add(`var removed = ${find(scope, principal)};`)
    .add(`db.${dbSet(principal)}.Remove(removed!);`)
    .add("await db.SaveChangesAsync();", deleteEffect(l))
}

function manyUsage(scope: Scope, code: Code, near: Link, far: Link): void {
  const [left, right, junction] = [near.principal, far.principal, near.dependent]
  const l = variable(near.nav.reference)
  const r = variable(far.nav.reference)
  code.add(`// Link an existing ${human(left.name)} to an existing ${human(right.name)}`)
  code.add(`var ${l} = ${find(scope, left)};`).add(`var ${r} = ${find(scope, right)};`)
  const extra = initializer(scope, junction)
  code
    .add(
      `db.${dbSet(junction)}.Add(new ${cls(junction)} { ${[`${near.nav.reference} = ${l}!`, `${far.nav.reference} = ${r}!`, ...extra].join(", ")} });`,
      `The link is a row of its own in ${dbSet(junction)}.`,
    )
    .add("await db.SaveChangesAsync();")
  code.gap().add(`// Read ${human(plural(left.name))} with their ${human(plural(right.name))}`)
  code.add(`var ${variables(left.name)} = await db.${dbSet(left)}`)
  code
    .add(`    .Include(e => e.${near.nav.inverse})`, "First hop: the junction rows.")
    .add(`    .ThenInclude(j => j.${far.nav.reference})`, `Second hop: from each junction row to its ${human(right.name)}.`)
    .add("    .ToListAsync();")
  code.gap().add(`// List one ${human(left.name)}’s ${human(plural(right.name))}`)
  code
    .add(`var linked = await db.${dbSet(junction)}`)
    .add(`    .Where(j => ${near.pairs.map((p) => `j.${prop(junction, p.fk)} == ${csValue(p.pk, exampleValue(scope.doc, left, p.pk))}`).join(" && ")})`)
    .add(`    .Select(j => j.${far.nav.reference})`)
    .add("    .ToListAsync();")
  code.gap().add("// Remove the link and keep both records")
  code
    .add(`var link = await db.${dbSet(junction)}.FirstAsync();`)
    .add(`db.${dbSet(junction)}.Remove(link);`, "Only the junction row is deleted.")
    .add("await db.SaveChangesAsync();")
  code.gap().add(`// Delete ${article(human(left.name))} ${human(left.name)}`)
  code.add(`db.${dbSet(left)}.Remove(${l}!);`).add("await db.SaveChangesAsync();", deleteEffect(near))
}
