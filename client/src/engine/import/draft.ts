import type { ModelDraft } from "../../types/ai.types"
import { primaryKey } from "../model"
import { sameName } from "../naming"
import type { DataType, ProjectDoc } from "../types"
import { buildDoc, markConventionalKey, rawColumn, type ImportResult, type RawEntity, type RawModel } from "./raw"

/** An AI draft goes through the same steps as pasted code, so the engine decides what it means and the learner sees it first. */
export const importDraft = (draft: ModelDraft, base: ProjectDoc): ImportResult => buildDoc(rawDraft(draft, base), base)

function rawDraft(draft: ModelDraft, base: ProjectDoc): RawModel {
  const entities = draft.tables.map((t) =>
    withKey({
      name: t.name,
      ...(t.description ? { description: t.description } : {}),
      attributes: t.columns.map((c) => rawColumn(c.name, c.type, { isPrimaryKey: c.primaryKey, nullable: !c.required, unique: c.unique })),
      uniqueGroups: [],
    }),
  )
  const keyType = (table: string): DataType | undefined => {
    const drafted = entities.find((e) => e.name === table)
    const known = base.entities.find((e) => e.name === table)
    const key = drafted ? drafted.attributes.filter((a) => a.isPrimaryKey) : known ? primaryKey(known) : []
    return key.length === 1 ? key[0].type : undefined
  }
  // A foreign key has the type of the key it points to, whatever the draft says. Twice, because that key may itself be a foreign key.
  for (let pass = 0; pass < 2; pass++)
    for (const link of draft.links) {
      const owner = entities.find((e) => e.name === link.table)
      const type = keyType(link.references)
      if (owner && type) owner.attributes = owner.attributes.map((a) => (sameName(a.name, link.column) ? { ...a, type } : a))
    }
  return {
    entities,
    links: draft.links.map((l) => ({
      dependent: l.table,
      principal: l.references,
      columns: [l.column],
      references: [],
      onDelete: l.onDelete,
      oneToOne: l.oneToOne,
    })),
    manyToMany: [],
    warnings: [],
  }
}

function withKey(raw: RawEntity): RawEntity {
  const entity = markConventionalKey(raw)
  if (entity.attributes.some((a) => a.isPrimaryKey)) return entity
  return { ...entity, attributes: [rawColumn("Id", "int", { isPrimaryKey: true, nullable: false }), ...entity.attributes] }
}

/** The draft in a few characters, for asking the AI to change it. */
export const draftText = (draft: ModelDraft): string =>
  [
    ...draft.tables.map(
      (t) =>
        `${t.name}(${t.columns.map((c) => `${c.name} ${c.type}${c.primaryKey ? " PK" : ""}${c.required ? "" : " NULL"}${c.unique ? " UNIQUE" : ""}`).join(", ")})`,
    ),
    ...draft.links.map((l) => `${l.table}.${l.column} -> ${l.references}, ${l.oneToOne ? "one-to-one" : "one-to-many"}, on delete ${l.onDelete}`),
  ].join("\n")
