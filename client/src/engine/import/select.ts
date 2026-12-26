import { isConfiguration } from "./efConfig"
import { extensionOf, hasModels, type SourceFile } from "./files"
import { enumNames, stripComments } from "./source"

/**
 * Finds the models in a whole project, however deep they are. The code says which classes are tables: a `DbSet<User>`, an
 * entity configuration, `@Entity()`. From those it follows base classes, relationships and enums to the files that hold them.
 */

/** Classes that carry data around instead of storing it. Only names that nobody gives to a table. */
const CARRIER = /(?:Dtos?|ViewModel|Command|Query|Handler|Validator|Controller|Repository|Configuration|Exception|Middleware)$/i
const DECLARES: Record<string, RegExp> = {
  cs: /^[ \t]*(?:\[[^\]\n]*\]\s*)*(?:(?:abstract|public|internal|sealed|static|partial|readonly)\s+)*(?:class|record(?:\s+(?:struct|class))?|struct|enum)\s+(\w+)/gm,
  ts: /^[ \t]*(?:@\w+\([^)\n]*\)\s*)*(?:(?:export|default|declare|abstract|const)\s+)*(?:class|interface|enum|type)\s+(\w+)/gm,
}
const IS_TABLE: Record<string, RegExp> = {
  cs: /\b(?:DbSet|IEntityTypeConfiguration|\.Entity|\w*DbContext)<([^>()]+)>/g,
  ts: /(?:@Entity\([\s\S]*?\bclass\s+|\bEntitySchema<\s*)(\w+)/g,
}
/** Where a class names another one that belongs to its shape: what it extends, and its relationships. */
const REFERS: Record<string, RegExp[]> = {
  cs: [/\b(?:class|record)\s+\w+[^:{;(]*:([^{]+)\{/g, /([\w.<>,?[\] ]+?)\s+\w+\s*\{\s*(?:get|init|set|private|protected|internal)\b/g],
  ts: [/\bextends\s+([\w<>, ]+)/g, /To(?:One|Many)\([^=)]*\)?\s*=>\s*(\w+)/g],
}

const wordsIn = (text: string) => text.match(/\w+/g) ?? []

interface Declared extends SourceFile {
  /** Without comments, so that a class in a comment is not found. */
  code: string
  names: string[]
}

function tablesIn(files: Declared[], extension: string): Set<string> {
  const pattern = IS_TABLE[extension]
  if (!pattern) return new Set()
  const declared = new Set(files.flatMap((f) => f.names))
  return new Set(files.flatMap((f) => [...f.code.matchAll(pattern)].flatMap((m) => wordsIn(m[1]))).filter((name) => declared.has(name)))
}

/** How many folders two files share from the top. */
function closeness(a: string, b: string): number {
  const [x, y] = [a.split("/"), b.split("/")]
  const at = x.findIndex((part, i) => part !== y[i])
  return at < 0 ? x.length : at
}

/** Files of one language in, the files that hold its models out. */
export function selectModels(files: SourceFile[]): SourceFile[] {
  const extension = files[0] ? extensionOf(files[0].path) : ""
  const all: Declared[] = files.map((f) => {
    const code = stripComments(f.text)
    return { ...f, code, names: DECLARES[extension] ? [...code.matchAll(DECLARES[extension])].map((m) => m[1]) : [] }
  })
  const tables = tablesIn(all, extension)
  if (tables.size === 0) {
    // Nothing says which classes are tables, as when only the folder with the models was opened. Then nearly all of them are.
    const kept = all.filter((f) => hasModels(f) && !(f.names.length > 0 && f.names.every((n) => CARRIER.test(n))))
    return kept.length > 0 ? kept : files.filter(hasModels)
  }

  const holders = new Map<string, Declared[]>()
  for (const f of all) for (const name of f.names) holders.set(name, [...(holders.get(name) ?? []), f])
  const certain = [...tables]
    .map((t) => holders.get(t) ?? [])
    .filter((h) => h.length === 1)
    .flat()
  /** Two projects may each have a `Unit`. The one that lives among the other tables is meant. */
  const holderOf = (name: string): Declared[] => {
    const found = holders.get(name) ?? []
    if (found.length < 2 || found.every((f) => new RegExp(`\\bpartial\\s+class\\s+${name}\\b`).test(f.code))) return found
    const score = (f: Declared) => certain.reduce((sum, c) => sum + closeness(f.path, c.path), 0)
    return [found.reduce((best, f) => (score(f) > score(best) ? f : best))]
  }
  const enums = new Set(all.flatMap((f) => [...enumNames(f.code)]))
  const chosen = new Set<Declared>()
  const queue = [...tables]
  const seen = new Set(queue)
  for (let name = queue.pop(); name; name = queue.pop())
    for (const file of holderOf(name)) {
      if (chosen.has(file)) continue
      chosen.add(file)
      const named = REFERS[extension].flatMap((pattern) => [...file.code.matchAll(pattern)].flatMap((m) => wordsIn(m[1])))
      for (const word of [...named, ...wordsIn(file.code).filter((w) => enums.has(w))])
        if (!seen.has(word) && holders.has(word) && !CARRIER.test(word)) {
          seen.add(word)
          queue.push(word)
        }
    }
  /** They say how the models are stored. */
  const configures = (f: Declared) => extension === "cs" && (isConfiguration(f.code) || /\bmodelBuilder\s*\.\s*Entity</i.test(f.code))
  return all.filter((f) => chosen.has(f) || configures(f))
}

/** The language that the tables are in. Without any table, the one that most of the models are in. */
export function mainLanguage(files: SourceFile[], extensions: string[]): string {
  const rank = extensions.map((extension) => {
    const own = files.filter((f) => extensionOf(f.path) === extension)
    const marked = own.filter((f) => IS_TABLE[extension] && new RegExp(IS_TABLE[extension].source).test(f.text)).length
    return { extension, marked, models: own.filter(hasModels).length }
  })
  return rank.sort((a, b) => b.marked - a.marked || b.models - a.models)[0].extension
}
