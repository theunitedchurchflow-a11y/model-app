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

/** Code for one relationship and its tables, or for the whole model when no relationship is given. */
export const generateCode = (doc: ProjectDoc, target: CodeTarget, relationshipId: string | null): CodeFile[] =>
  doc.entities.length === 0 ? [] : GENERATORS[target](scopeFor(doc, relationshipId))

export const codeText = (file: CodeFile): string => file.lines.map((l) => l.text).join("\n")
