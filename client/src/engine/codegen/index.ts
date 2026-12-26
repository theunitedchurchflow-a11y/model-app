import { relativePath } from "../folders"
import type { ProjectDoc } from "../types"
import { scopeFor, type CodeFile } from "./common"
import { generateEfCore } from "./efcore"
import { generatePrisma } from "./prisma"
import { generateSql } from "./sql"
import { generateTypeOrm } from "./typeorm"

export type { CodeFile, CodeLine } from "./common"

export const CODE_TARGETS = ["efcore", "typeorm", "prisma", "sql"] as const
export type CodeTarget = (typeof CODE_TARGETS)[number]

export const TARGET_LABEL: Record<CodeTarget, string> = { efcore: "C# EF Core", typeorm: "TypeORM", prisma: "Prisma", sql: "SQL" }

const GENERATORS = { efcore: generateEfCore, typeorm: generateTypeOrm, prisma: generatePrisma, sql: generateSql }

export interface PlacedFile extends CodeFile {
  /** What its folder is stored under. A model's file has one folder in every language. */
  key: string
  /** Empty when it is in none. */
  folder: string
}

export const filePath = (file: { name: string; folder: string }): string => (file.folder ? `${file.folder}/${file.name}` : file.name)

/** Code for one relationship and its tables, or for the whole model when no relationship is given. */
export function generateCode(doc: ProjectDoc, target: CodeTarget, relationshipId: string | null): PlacedFile[] {
  if (doc.entities.length === 0) return []
  const files = GENERATORS[target](scopeFor(doc, relationshipId)).map((f): PlacedFile => {
    const key = f.modelId ?? `${target}/${f.name}`
    return { ...f, key, folder: doc.folders?.[key] ?? "" }
  })
  return files.some((f) => f.folder) ? files.map((f) => relink(f, files)) : files
}

/** The generators write every path as if all files were side by side. This corrects them for the folders the files are in. */
function relink(file: PlacedFile, files: PlacedFile[]): PlacedFile {
  /** A path that is not one of these files, such as `data-source`, stays outside the folders. */
  const placed = (path: string) => {
    const target = files.find((f) => f.name === path || f.name === `${path}.ts`)
    return target?.folder ? `${target.folder}/${path}` : path
  }
  const text = (line: string) =>
    line
      .replace(/\b(from |output\s*=\s*)"\.\/([^"]+)"/, (_, start: string, path: string) => `${start}"${relativePath(file.folder, placed(path))}"`)
      .replace(/\bschema: "([^"]+)"/, (_, path: string) => `schema: "${relativePath(file.folder, placed(path)).replace(/^\.\//, "")}"`)
  return file.language === "typescript" || file.language === "prisma" ? { ...file, lines: file.lines.map((l) => ({ ...l, text: text(l.text) })) } : file
}

export const codeText = (file: CodeFile): string => file.lines.map((l) => l.text).join("\n")
