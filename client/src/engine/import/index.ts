import type { Suggestion } from "../infer"
import type { ProjectDoc } from "../types"
import { validateDoc } from "../validate"
import { parseCsharp } from "./csharp"
import { placeInFolders } from "./files"
import { parseJsonSchema, parseProjectExport } from "./jsonSchema"
import { buildDoc, type ImportResult, type RawEntity } from "./raw"
import { parseSql } from "./sql"
import { parseTypescript } from "./typescript"

export type { ImportResult } from "./raw"
export type { ModelUpdate } from "./update"

export const IMPORT_FORMATS = ["sql", "csharp", "typescript", "json"] as const
export type ImportFormat = (typeof IMPORT_FORMATS)[number]

export const FORMAT_LABEL: Record<ImportFormat, string> = {
  sql: "SQL CREATE TABLE",
  csharp: "C# classes",
  typescript: "TypeScript entities",
  json: "JSON Schema",
}

export function detectFormat(source: string): ImportFormat | null {
  if (/^\s*[[{]/.test(source) && /"\s*:/.test(source)) return "json"
  if (/\bcreate\s+(\w+\s+)?table\b/i.test(source)) return "sql"
  if (/\{\s*get\s*;/.test(source) || /\bpublic\s+(partial\s+|sealed\s+)?class\b/.test(source)) return "csharp"
  if (/@Entity\b|\b(interface|type|class)\s+\w+/.test(source)) return "typescript"
  return null
}

const PARSERS = { sql: parseSql, csharp: parseCsharp, typescript: parseTypescript, json: parseJsonSchema }

/**
 * Adds what the text describes to `base`. Nothing uncertain is applied: it comes back in `questions`.
 * With `update`, models that are already there are corrected instead of added a second time.
 */
export function importModels(source: string, format: ImportFormat, base: ProjectDoc, update = false): ImportResult {
  if (format === "json") {
    const doc = parseProjectExport(source)
    if (doc)
      return {
        doc: mergeProject(base, doc),
        questions: [],
        updated: [],
        warnings: base.entities.length > 0 ? ["This project was added beside the models you already have."] : [],
      }
  }
  // The code may refer to models of the project without containing them.
  const known: RawEntity[] = base.entities.map((e) => ({ name: e.name, attributes: e.attributes, uniqueGroups: [] }))
  const raw = PARSERS[format](source, known)
  const result = buildDoc({ ...raw, entities: placeInFolders(source, raw.entities) }, base, update)
  return { ...result, questions: [...fixesFor(result), ...result.questions] }
}

/** Errors on the corrected models that the code does not solve, such as a many-to-many that no table stores. */
function fixesFor({ doc, updated }: ImportResult): Suggestion[] {
  if (updated.length === 0) return []
  const ids = new Set(updated.map((u) => u.id))
  return validateDoc(doc)
    .filter((i) => i.severity === "error" && i.fixes.length > 0 && i.entityIds.some((id) => ids.has(id)))
    .map((i) => ({
      key: `import:fix:${i.id}`,
      kind: "fix",
      title: i.fixes[0].label,
      reason: `${i.title}. ${i.suggestion}`,
      confidence: "high",
      entityIds: i.entityIds,
      apply: i.fixes[0].apply,
    }))
}

function mergeProject(base: ProjectDoc, added: ProjectDoc): ProjectDoc {
  if (base.entities.length === 0) return added
  // Importing the same export twice must not create two models with one id.
  const known = new Set([...base.entities.map((e) => e.id), ...base.relationships.map((r) => r.id)])
  const ids = new Map<string, string>()
  const fresh = JSON.parse(JSON.stringify(added), (_key, v: unknown) => {
    if (typeof v !== "string" || !known.has(v)) return v
    if (!ids.has(v)) ids.set(v, crypto.randomUUID())
    return ids.get(v)
  }) as ProjectDoc
  const rekey = <T>(map: Record<string, T>) => Object.fromEntries(Object.entries(map).map(([k, v]) => [ids.get(k) ?? k, v]))
  return {
    ...base,
    entities: [...base.entities, ...fresh.entities],
    relationships: [...base.relationships, ...fresh.relationships],
    records: { ...base.records, ...rekey(fresh.records) },
    positions: { ...base.positions, ...rekey(fresh.positions) },
    collapsed: [...base.collapsed, ...fresh.collapsed],
    dismissed: [...base.dismissed, ...fresh.dismissed],
    folders: { ...base.folders, ...rekey(fresh.folders ?? {}) },
  }
}
