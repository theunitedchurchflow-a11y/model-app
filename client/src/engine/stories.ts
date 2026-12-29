import type { UserStory } from "../types/ai.types"
import { entityById, fkNames, foreignKeys, isJunction, isRequired } from "./model"
import { article } from "./naming"
import type { ProjectDoc } from "./types"

/** The server takes no more than this. */
export const MAX_STORY_FACTS = 100_000

/**
 * The model in as few words as stories need: no column types, so that a large project still fits.
 * With `among`, only those models, and the foreign keys that touch them.
 */
export function storyFacts(doc: ProjectDoc, among: ReadonlySet<string> | null): string {
  const tables = doc.entities
    .filter((e) => !among || among.has(e.id))
    .map((e) => {
      const columns = e.attributes.map((a) => `${a.name}${a.nullable ? " (optional)" : ""}${a.unique ? " (unique)" : ""}`)
      return `${e.name}${isJunction(doc, e.id) ? " [junction]" : ""}${e.description ? ` (${e.description.replace(/\.$/, "")})` : ""}: ${columns.join(", ")}`
    })
  const links = foreignKeys(doc)
    .filter((r) => !among || among.has(r.dependentId) || among.has(r.principalId))
    .map((r) => {
      const [from, to] = [entityById(doc, r.dependentId)?.name, entityById(doc, r.principalId)?.name]
      const each = r.kind === "one-to-one" ? "at most one" : "many"
      return `${from}.${fkNames(doc, r)} -> ${to}: each ${to} has ${each} ${from}, ${isRequired(doc, r) ? "required" : "optional"}, on delete ${r.onDelete}`
    })
  return ["Tables:", ...tables, "Foreign keys:", ...links].join("\n")
}

export const storySentence = ({ role, want, benefit }: UserStory): string =>
  `As ${article(role)} ${role}, I want ${want}${benefit ? `, so that ${benefit}` : ""}.`

/** Stories of one area together, in the order the areas first appear. */
export function byArea(stories: UserStory[]): { area: string; stories: UserStory[] }[] {
  const areas = new Map<string, UserStory[]>()
  for (const s of stories) areas.set(s.area, [...(areas.get(s.area) ?? []), s])
  return [...areas].map(([area, list]) => ({ area, stories: list }))
}

/** For a document, a wiki or an issue tracker. */
export function storiesMarkdown(project: string, stories: UserStory[]): string {
  const story = (s: UserStory) =>
    [
      `### ${s.title}`,
      storySentence(s),
      s.acceptance.map((a) => `- [ ] ${a}`).join("\n"),
      s.tables.length > 0 ? `Models: ${s.tables.join(", ")}` : "",
      s.basis === "assumed" ? "_Assumed, so check it with the people who use the app._" : "",
    ]
      .filter(Boolean)
      .join("\n\n")
  return `${[`# User stories: ${project}`, ...byArea(stories).flatMap((g) => [`## ${g.area}`, ...g.stories.map(story)])].join("\n\n")}\n`
}
