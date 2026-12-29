import { describe, expect, it } from "vitest"
import type { UserStory } from "../types/ai.types"
import { EXAMPLES } from "./examples"
import { MAX_STORY_FACTS, storiesMarkdown, storyFacts, storySentence } from "./stories"

const story = (over: Partial<UserStory> = {}): UserStory => ({
  area: "Orders",
  title: "See late orders",
  role: "order clerk",
  want: "to see late orders",
  benefit: "I can call the customer",
  acceptance: ["Late orders come first"],
  tables: ["Order"],
  basis: "model",
  ...over,
})

describe("user stories", () => {
  it("read as one sentence", () => {
    expect(storySentence(story())).toBe("As an order clerk, I want to see late orders, so that I can call the customer.")
    expect(storySentence(story({ role: "manager", benefit: "" }))).toBe("As a manager, I want to see late orders.")
  })

  it("group by area in Markdown, and mark what was assumed", () => {
    const text = storiesMarkdown("Shop", [story(), story({ area: "Stock", title: "Count stock", basis: "assumed" }), story({ title: "Cancel" })])
    expect(text.match(/^#+ .+$/gm)).toEqual(["# User stories: Shop", "## Orders", "### See late orders", "### Cancel", "## Stock", "### Count stock"])
    expect(text).toContain("- [ ] Late orders come first")
    expect(text.match(/_Assumed/g)).toHaveLength(1)
  })

  it("fit a project of 200 models with 10 columns each", () => {
    const doc = EXAMPLES[0].build()
    const [first] = doc.entities
    const [column] = first.attributes
    const entities = Array.from({ length: 200 }, (_, i) => ({
      ...first,
      id: `e${i}`,
      name: `ProjectBudgetLine${i}`,
      attributes: Array.from({ length: 10 }, (_, j) => ({ ...column, id: `e${i}a${j}`, name: `approvedAmount${j}` })),
    }))
    expect(storyFacts({ ...doc, entities, relationships: [] }, null).length).toBeLessThan(MAX_STORY_FACTS)
  })

  it("describe only the models that were searched for", () => {
    const doc = EXAMPLES[0].build()
    const [first] = doc.entities
    const tables = (facts: string) => facts.split("Foreign keys:")[0].trim().split("\n").length - 1
    expect(tables(storyFacts(doc, null))).toBe(doc.entities.length)
    expect(tables(storyFacts(doc, new Set([first.id])))).toBe(1)
  })
})
