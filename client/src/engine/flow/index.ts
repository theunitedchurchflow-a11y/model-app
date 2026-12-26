import { readCodeBase } from "./codeBase"
import type { CodeFile } from "./csharp"
import { FlowReader, type Flow, type RepositoryMethod } from "./flows"

export type { CodeFile } from "./csharp"
export type { Asked, Endpoint, Flow, Lane, RepositoryMethod, Step } from "./flows"
export type { Facts, Finding, Fix, Layer, Level } from "./advice"
export { betterFacts, keyOf, layersOf, workOf, worstOf, WORST } from "./advice"
export { explain, type Part } from "./explain"
export { findingsOf, LANES } from "./flows"
export { valueWords, whenWords } from "./words"

/** All requests of a project, and what its repositories ask the database. */
export interface CodeMap {
  flows: Flow[]
  repositories: RepositoryMethod[]
}

export function readProject(files: CodeFile[]): CodeMap {
  const reader = new FlowReader(readCodeBase(files))
  const flows = reader.flows().sort((a, b) => a.feature.localeCompare(b.feature) || a.title.localeCompare(b.title))
  return { flows, repositories: reader.repositories(flows) }
}
