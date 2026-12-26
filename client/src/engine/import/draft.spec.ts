import { describe, expect, it } from "vitest"
import type { ModelDraft } from "../../types/ai.types"
import { emptyDoc, type ProjectDoc } from "../types"
import { validateDoc } from "../validate"
import { draftText, importDraft } from "./draft"

type Column = ModelDraft["tables"][number]["columns"][number]
const column = (name: string, over: Partial<Column> = {}): Column => ({ name, type: "int", primaryKey: false, required: true, unique: false, ...over })
const draft = (over: Partial<ModelDraft>): ModelDraft => ({
  summary: "",
  tables: [],
  links: [],
  assumptions: [],
  followUpQuestions: [],
  imagesIgnored: false,
  model: "m",
  creditsCharged: 0,
  ...over,
})
const link = (table: string, col: string, references: string, over = {}) => ({
  table,
  column: col,
  references,
  oneToOne: false,
  onDelete: "restrict" as const,
  ...over,
})
const table = (name: string, columns: Column[]) => ({ name, description: `${name} row`, columns })
const id = column("Id", { primaryKey: true })
const typeOf = (doc: ProjectDoc, t: string, c: string) => doc.entities.find((e) => e.name === t)?.attributes.find((a) => a.name === c)?.type

describe("importDraft", () => {
  it("builds tables, links and a many-to-many through its junction, with no errors", () => {
    const { doc, questions, warnings } = importDraft(
      draft({
        tables: [
          table("Book", [id, column("Title", { type: "string" })]),
          table("Author", [id, column("Name", { type: "string" })]),
          table("BookAuthor", [column("BookId", { primaryKey: true }), column("AuthorId", { primaryKey: true })]),
          table("Copy", [id, column("BookId")]),
        ],
        links: [
          link("BookAuthor", "BookId", "Book", { onDelete: "cascade" }),
          link("BookAuthor", "AuthorId", "Author", { onDelete: "cascade" }),
          link("Copy", "BookId", "Book"),
        ],
      }),
      emptyDoc(),
    )
    expect(doc.relationships.map((r) => r.kind).sort()).toEqual(["many-to-many", "one-to-many", "one-to-many", "one-to-many"])
    expect(doc.entities[0].description).toBe("Book row")
    expect([questions, warnings]).toEqual([[], []])
    expect(validateDoc(doc).filter((i) => i.severity === "error")).toEqual([])
  })

  it("gives a foreign key the type of its target, also in the project, and a table without a key an Id", () => {
    const base = importDraft(draft({ tables: [table("Customer", [column("Id", { type: "uuid", primaryKey: true })])] }), emptyDoc()).doc
    const { doc } = importDraft(
      draft({
        tables: [
          table("Profile", [column("CustomerId", { primaryKey: true, type: "string" })]),
          table("Note", [column("ProfileId"), column("Text", { type: "text" })]),
        ],
        links: [link("Note", "ProfileId", "Profile"), link("Profile", "CustomerId", "Customer", { oneToOne: true })],
      }),
      base,
    )
    expect([typeOf(doc, "Profile", "CustomerId"), typeOf(doc, "Note", "ProfileId")]).toEqual(["uuid", "uuid"])
    expect(doc.entities.find((e) => e.name === "Note")?.attributes[0]).toMatchObject({ name: "Id", isPrimaryKey: true })
    expect(doc.relationships.map((r) => r.kind).sort()).toEqual(["one-to-many", "one-to-one"])
    expect(doc.entities).toHaveLength(3)
  })

  it("writes a draft down for the next round", () => {
    expect(
      draftText(draft({ tables: [table("Order", [id, column("Paid", { type: "date", required: false })])], links: [link("Order", "UserId", "User")] })),
    ).toBe("Order(Id int PK, Paid date NULL)\nOrder.UserId -> User, one-to-many, on delete restrict")
  })
})
