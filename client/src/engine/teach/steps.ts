import { entityById, fkNames, isForeignKey, isManyToMany, isRequired, relationshipById, relationshipType, resolveColumns, type Resolved } from "../model"
import { article, human, plural } from "../naming"
import { labelAttribute, linksOf, rowById, rowLabel, showCell } from "../linking"
import { cascadeReach } from "../deletion"
import type { Entity, ForeignKeyRelationship, ManyToManyRelationship, ProjectDoc, RelationshipType } from "../types"

/** What the panel shows beside the words of a step. */
export type StepVisual = "structure" | "records" | "query" | "delete" | "code" | null

export interface TeachStep {
  id: string
  title: string
  /** Paragraphs. `**bold**`, `` `code` `` and `[[glossary-key|text]]` are understood. */
  body: string[]
  points?: string[]
  visual: StepVisual
}

const ANALOGY: Record<RelationshipType, string> = {
  "one-to-one": "Think of a country and its capital city: one of each, and each belongs only to the other.",
  "one-to-many": "Think of a mother and her children: she can have several, and each child has one mother.",
  "many-to-one": "Think of children and their mother: several children can point to the same mother.",
  "many-to-many": "Think of actors and films: an actor appears in many films, and a film has many actors.",
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const one = (e: Entity) => human(e.name)
const many = (e: Entity) => human(plural(e.name))
const a = (e: Entity) => `${article(one(e))} ${one(e)}`
const code = (text: string) => `\`${text}\``

/** The nine steps for one relationship, written from its own tables, rules and sample rows. */
export function teachSteps(doc: ProjectDoc, relationshipId: string): TeachStep[] {
  const r = relationshipById(doc, relationshipId)
  if (isManyToMany(r)) return manySteps(doc, r)
  const resolved = isForeignKey(r) ? resolveColumns(doc, r) : null
  return isForeignKey(r) && resolved ? linkSteps(doc, r, resolved) : []
}

/** One sentence that sums the relationship up. */
export function summarise(doc: ProjectDoc, relationshipId: string): string {
  const r = relationshipById(doc, relationshipId)
  if (isManyToMany(r)) {
    const [left, right] = [entityById(doc, r.leftId), entityById(doc, r.rightId)]
    return left && right ? `${cap(a(left))} can have many ${many(right)}, and ${a(right)} can have many ${many(left)}.` : ""
  }
  const x = isForeignKey(r) ? resolveColumns(doc, r) : null
  if (!isForeignKey(r) || !x) return "This relationship is incomplete: its foreign key column is missing."
  const [p, d] = [x.principal, x.dependent]
  const must = isRequired(doc, r) ? "must belong to one" : "may belong to one"
  if (r.kind === "one-to-one") return `${cap(a(p))} has at most one ${one(d)}, and ${a(d)} ${must} ${one(p)}.`
  if (p.id === d.id) return `${cap(a(d))} can point to another ${one(p)}, and many ${many(d)} can point to the same one.`
  return r.perspective === "dependent"
    ? `Many ${many(d)} can point to the same ${one(p)}. Each ${one(d)} ${must} ${one(p)}.`
    : `One ${one(p)} can have many ${many(d)}. Each ${one(d)} ${must} ${one(p)}.`
}

function linkSteps(doc: ProjectDoc, r: ForeignKeyRelationship, { principal: p, dependent: d, pairs }: Resolved): TeachStep[] {
  const type = relationshipType(r)
  const isOne = r.kind === "one-to-one"
  const self = p.id === d.id
  const required = isRequired(doc, r)
  const fk = fkNames(doc, r)
  const pk = pairs.map((x) => x.pk.name).join(" + ")
  const link = linksOf(doc, r)[0]
  const [child, parent] = link ? [rowById(doc, d.id, link.dependentRowId), rowById(doc, p.id, link.principalRowId)] : []
  const value = child ? pairs.map((x) => showCell(child.values[x.fk.id])).join(", ") : null
  const label = labelAttribute(p)
  return [
    {
      id: "what",
      title: "What is this relationship?",
      body: [
        `**${summarise(doc, r.id)}**`,
        self
          ? "This is a **self-referencing** relationship: both ends are the same table. Think of an organisation chart, where every box is a person and the lines join person to person."
          : ANALOGY[type],
        ...(type === "many-to-one"
          ? [`Many-to-one is not a new kind of relationship. It is the same link as “one ${one(p)} has many ${many(d)}”, read from the ${one(d)}’s side.`]
          : []),
      ],
      visual: "structure",
    },
    {
      id: "why",
      title: "Why do we need it?",
      body: [
        `You could copy the ${one(p)}’s ${label && !label.isPrimaryKey ? human(label.name) : "details"} into every ${one(d)} row. It works until something changes: then you have to find and correct every copy, and one missed copy makes your data disagree with itself.`,
        `With a relationship, each ${one(p)} is stored **once**. The ${many(d)} only remember which one is theirs.`,
        ...(isOne ? [`One table could also hold both. Splitting them keeps optional or private details away from the main ${one(p)} table.`] : []),
      ],
      visual: null,
    },
    {
      id: "app",
      title: "How does it work in a real application?",
      body: [
        self
          ? `A screen shows ${a(d)}. The application reads its ${code(fk)} and looks in the same table for the ${one(p)} it names.`
          : `A screen shows ${a(p)}${isOne ? ` with its ${one(d)}` : ` and a list of its ${many(d)}`}. The application asks the database for the ${many(d)} whose ${code(fk)} matches that ${one(p)}.`,
        required
          ? `When someone adds ${a(d)}, the form has to ask which ${one(p)} it belongs to, because the link is **required**.`
          : `When someone adds ${a(d)}, choosing ${self ? `a related ${one(p)}` : a(p)} can wait, because the link is **optional**.`,
      ],
      visual: null,
    },
    {
      id: "where",
      title: "Which table holds the foreign key?",
      body: [
        `**${d.name}** does, in ${code(fk)}. A [[foreign-key|foreign key]] stores the [[primary-key|key]] of a row ${self ? "in the same table" : "in another table"}: here, ${code(`${p.name}.${pk}`)}.`,
        isOne
          ? `In a one-to-one, either table could hold it. Put it in the one that cannot exist without the other. The column must also be [[unique]], or two ${many(d)} could claim the same ${one(p)} and it would be one-to-many.`
          : `It has to be on the **many** side. ${cap(a(d))} has one ${one(p)}, and that fits in one column. ${cap(a(p))} can have any number of ${many(d)}, and those would not fit in one column of ${p.name}.`,
      ],
      visual: "structure",
    },
    {
      id: "connect",
      title: "How do the records connect?",
      body:
        child && parent
          ? [
              `Look at **${rowLabel(d, child)}**. Its ${code(fk)} is **${value}**.`,
              `The database looks in ${p.name} for the row whose ${code(pk)} is **${value}**, and finds **${rowLabel(p, parent)}**.`,
              "Nothing else joins them. Two equal values are the whole connection.",
            ]
          : [
              `${cap(a(d))}’s ${code(fk)} holds the same value as one ${one(p)}’s ${code(pk)}. Two equal values are the whole connection.`,
              "Add sample records in the Data view to see it with real rows.",
            ],
      visual: "records",
    },
    {
      id: "query",
      title: "How do I get the related records?",
      body: [
        `Use a [[join|JOIN]]. It puts a ${p.name} row beside a ${d.name} row wherever ${code(`${d.name}.${fk}`)} equals ${code(`${p.name}.${pk}`)}.`,
        "In code, an [[orm|ORM]] writes the JOIN for you when you ask it to include the related records.",
      ],
      visual: "query",
    },
    { id: "delete", title: "What happens when a record is deleted?", body: deleteBody(doc, r, p, d, fk), visual: "delete" },
    { id: "mistakes", title: "Common beginner mistakes", body: [], points: mistakes(p, d, fk, isOne, self, r), visual: null },
    {
      id: "code",
      title: "How do I write it in code?",
      body: [
        `The ${d.name} class gets the foreign key ${code(fk)} and a [[navigation|navigation property]] that leads to its ${one(p)}. The ${p.name} class gets ${isOne ? `one property for its ${one(d)}` : `a collection of ${many(d)}`}.`,
        "Only the foreign key becomes a column. The navigation properties exist in code only.",
      ],
      visual: "code",
    },
  ]
}

function deleteBody(doc: ProjectDoc, r: ForeignKeyRelationship, p: Entity, d: Entity, fk: string): string[] {
  const reach = [...new Set(cascadeReach(doc, p.id).map((x) => entityById(doc, x.entityId)!))].filter((e) => e.id !== d.id)
  const rule = {
    cascade: [
      `The rule here is [[cascade|**cascade**]]. Deleting ${a(p)} also deletes every ${one(d)} that points to it.`,
      ...(reach.length > 0 ? [`The cascade goes further: it can also delete rows in ${reach.map((e) => `**${e.name}**`).join(", ")}.`] : []),
      `Use it when ${a(d)} means nothing without its ${one(p)}.`,
    ],
    restrict: [
      `The rule here is [[restrict|**restrict**]]. The database refuses to delete ${a(p)} while any ${one(d)} still points to it.`,
      `This is the safe choice. You have to move or delete the ${many(d)} first, so nothing disappears by surprise.`,
    ],
    "set-null": [
      `The rule here is [[set-null|**set null**]]. The ${many(d)} stay, and their ${code(fk)} becomes [[null|NULL]].`,
      `It only works when the link is optional, because the column has to be allowed to be empty.`,
    ],
  }[r.onDelete]
  return [
    ...rule,
    `Deleting ${a(d)} never affects its ${one(p)}. In every case the database keeps [[integrity|referential integrity]]: no foreign key is left pointing at nothing.`,
  ]
}

const mistakes = (p: Entity, d: Entity, fk: string, isOne: boolean, self: boolean, r: ForeignKeyRelationship): string[] => [
  isOne
    ? `**Forgetting that \`${fk}\` must be unique.** Without it the database happily accepts a second ${one(d)} for the same ${one(p)}.`
    : `**Putting the foreign key on the wrong side.** A single \`${human(d.name).replace(/ /g, "_")}_id\` column in ${p.name} could remember only one ${one(d)}.`,
  `**Adding ${a(d)} before its ${one(p)} exists.** The database rejects a foreign key that points to nothing.`,
  "**Using different types for the two columns.** A text foreign key cannot reference a number key.",
  ...(self
    ? [
        `**Making the link required.** The first ${one(d)} would have nobody to point to.`,
        "**Pointing a row at itself, or in a circle.** The database allows it, so the application has to check.",
      ]
    : []),
  ...(r.onDelete === "cascade" ? [`**Forgetting about the cascade.** Deleting one ${one(p)} can remove many ${many(d)} without asking.`] : []),
  "**Expecting related records to load by themselves.** Most ORMs leave them empty until you ask for them.",
]

function manySteps(doc: ProjectDoc, r: ManyToManyRelationship): TeachStep[] {
  const [left, right, junction] = [entityById(doc, r.leftId), entityById(doc, r.rightId), entityById(doc, r.junctionId)]
  if (!left || !right) return []
  const what: TeachStep = {
    id: "what",
    title: "What is this relationship?",
    body: [`**${summarise(doc, r.id)}**`, ANALOGY["many-to-many"]],
    visual: "structure",
  }
  const halves = [r.leftRelId, r.rightRelId].map((id) => relationshipById(doc, id)).filter(isForeignKey)
  if (!junction || halves.length < 2)
    return [
      what,
      {
        id: "where",
        title: "What is missing?",
        body: [
          `A database cannot store this link directly. One column of ${left.name} holds one value, so it cannot list many ${many(right)}, and the same is true the other way round.`,
          `It needs a [[junction|junction table]] between them, where each row links one ${one(left)} to one ${one(right)}. Open **Issues** to add it.`,
        ],
        visual: null,
      },
    ]
  const [toLeft, toRight] = halves
  const [fkLeft, fkRight] = [fkNames(doc, toLeft), fkNames(doc, toRight)]
  const first = linksOf(doc, toLeft)[0]
  const second = linksOf(doc, toRight).find((l) => l.dependentRowId === first?.dependentRowId)
  const names =
    first && second ? [rowLabel(left, rowById(doc, left.id, first.principalRowId)), rowLabel(right, rowById(doc, right.id, second.principalRowId))] : null
  const cascades = halves.every((h) => h.onDelete === "cascade")
  return [
    what,
    {
      id: "why",
      title: "Why do we need it?",
      body: [
        `Suppose ${left.name} had one ${code(fkRight)} column. Each ${one(left)} could then have only one ${one(right)}. Adding ${code(`${fkRight}2`)} and ${code(`${fkRight}3`)} only moves the limit, and makes searching painful.`,
        `A third table removes the limit. Any ${one(left)} can be linked to any number of ${many(right)}, by adding rows instead of columns.`,
      ],
      visual: null,
    },
    {
      id: "app",
      title: "How does it work in a real application?",
      body: [
        `When someone links ${a(left)} to ${a(right)}, the application adds one row to **${junction.name}**. Neither ${left.name} nor ${right.name} changes.`,
        `The junction can also describe the link itself, such as when it was made. That fact belongs to the pair, not to either side.`,
      ],
      visual: null,
    },
    {
      id: "where",
      title: "Which table holds the foreign key?",
      body: [
        `Neither ${left.name} nor ${right.name}. The [[junction|junction table]] **${junction.name}** holds **two**: ${code(fkLeft)} points to ${left.name}, and ${code(fkRight)} points to ${right.name}.`,
        `So a many-to-many is really **two one-to-many relationships** that meet in the middle. The pair should be unique, often as a [[composite-key|composite key]], so the same link cannot be stored twice.`,
      ],
      visual: "structure",
    },
    {
      id: "connect",
      title: "How do the records connect?",
      body: names
        ? [
            `Start at **${names[0]}**. Find the ${junction.name} rows whose ${code(fkLeft)} holds its key.`,
            `One of those rows has a ${code(fkRight)} that leads to **${names[1]}**.`,
            "It is always two hops: from one side to the junction, then from the junction to the other side.",
          ]
        : [
            `From ${a(left)}, find its rows in ${junction.name}. Each of those rows names one ${one(right)}.`,
            "Add sample records in the Data view to see it with real rows.",
          ],
      visual: "records",
    },
    {
      id: "query",
      title: "How do I get the related records?",
      body: [
        `Use two [[join|JOINs]]: ${left.name} to ${junction.name}, then ${junction.name} to ${right.name}.`,
        `${cap(a(left))} appears once for every ${one(right)} it is linked to. Repeated names in the result are normal.`,
      ],
      visual: "query",
    },
    {
      id: "delete",
      title: "What happens when a record is deleted?",
      body: cascades
        ? [
            `Deleting ${a(left)} also deletes its rows in ${junction.name} ([[cascade]]). The ${many(right)} themselves stay.`,
            "That is usually what you want: a link means nothing when one end is gone.",
          ]
        : [
            `The two foreign keys in ${junction.name} have their own delete rules. While one is **restrict**, you have to remove the links before deleting the record they point to.`,
          ],
      visual: "delete",
    },
    {
      id: "mistakes",
      title: "Common beginner mistakes",
      body: [],
      points: [
        `**Leaving out the junction table.** Storing a list such as “1, 4, 7” in one column cannot be checked or joined by the database.`,
        "**Allowing the same pair twice.** Make both foreign keys together the primary key, or give them a unique rule.",
        `**Putting facts about the link in the wrong table.** They belong in ${junction.name}, not in ${left.name}.`,
        `**Deleting the ${one(right)} to unlink it.** Delete the ${junction.name} row instead.`,
      ],
      visual: null,
    },
    {
      id: "code",
      title: "How do I write it in code?",
      body: [
        `${junction.name} becomes a class of its own, with two foreign keys and two [[navigation|navigation properties]]. ${left.name} and ${right.name} each get a collection of ${junction.name} rows.`,
        "Some ORMs can hide the junction. Writing it out shows what is really stored, and gives you somewhere to put extra columns.",
      ],
      visual: "code",
    },
  ]
}

/** A compact, plain-text account of the relationship for the AI tutor. It states facts only. */
export function factsAbout(doc: ProjectDoc, relationshipId: string | null): string {
  const lines = doc.entities.map(
    (e) =>
      `${e.name}(${e.attributes.map((x) => `${x.name} ${x.type}${x.isPrimaryKey ? " PK" : ""}${x.nullable ? " NULL" : ""}${x.unique ? " UNIQUE" : ""}`).join(", ")})`,
  )
  const links = doc.relationships
    .filter(isForeignKey)
    .map(
      (r) =>
        `${entityById(doc, r.dependentId)?.name}.${fkNames(doc, r)} -> ${entityById(doc, r.principalId)?.name}: ${r.kind}, ${isRequired(doc, r) ? "required" : "optional"}, on delete ${r.onDelete}`,
    )
  const summary = relationshipId ? [`The learner is looking at: ${summarise(doc, relationshipId)}`] : []
  return [...summary, "Tables:", ...lines, "Foreign keys:", ...links].join("\n").slice(0, 20_000)
}
