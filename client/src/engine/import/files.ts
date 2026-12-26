import { cleanFolder } from "../folders"
import { isConfiguration } from "./efConfig"
import type { RawEntity } from "./raw"
import { stripComments } from "./source"

/** Several files are read as one text. A line before each says which file it was, and that is how a model finds its folder. */

export interface SourceFile {
  /** With its folders, such as `Domain/Users/User.cs`. */
  path: string
  text: string
}

export interface Sources {
  files: SourceFile[]
  /** What was typed or pasted beside the files. It belongs to no folder. */
  pasted: string
}

const PASTE_HERE = "Paste more below this line"
const MARK = new RegExp(`^[ \\t]*(?:\\/\\/|--) (?:File: (.+)|${PASTE_HERE})[ \\t]*$`, "gm")

export function splitSources(source: string): Sources {
  const marks = [...source.matchAll(MARK)]
  const files: SourceFile[] = []
  const pasted = [source.slice(0, marks[0]?.index)]
  marks.forEach((m, i) => {
    const text = source.slice(m.index + m[0].length, marks[i + 1]?.index).trim()
    if (m[1]) files.push({ path: m[1].trim(), text })
    else pasted.push(text)
  })
  return {
    files,
    pasted: pasted
      .map((p) => p.trim())
      .filter(Boolean)
      .join("\n\n"),
  }
}

/** Readable by the parsers, because each of these languages takes one of the two marks as a comment. */
export function joinSources({ files, pasted }: Sources): string {
  if (files.length === 0) return pasted
  const mark = extensionOf(files[0].path) === "sql" ? "--" : "//"
  return `${files.map((f) => `${mark} File: ${f.path}\n${f.text.trim()}\n\n`).join("")}${mark} ${PASTE_HERE}\n${pasted}`
}

const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1)
const namespaceOf = (text: string) => /^\s*namespace\s+([\w.]+)/m.exec(text)?.[1]

/** A folder and one inside it can both be opened. Their paths then differ at the start, although the file is the same one. */
function isSameFile(a: SourceFile, b: SourceFile): boolean {
  if (a.path === b.path || a.text.trim() === b.text.trim()) return true
  const inside = a.path.endsWith(`/${b.path}`) || b.path.endsWith(`/${a.path}`)
  return inside && namespaceOf(a.text) !== undefined && namespaceOf(a.text) === namespaceOf(b.text)
}

/** A file that is there already takes the new text, and is not added a second time. */
export function addFiles(source: string, added: SourceFile[]): { text: string; isNew: number; changed: number; same: number } {
  const { files, pasted } = splitSources(source)
  const byName = new Map<string, SourceFile[]>()
  for (const f of files) byName.set(fileName(f.path), [...(byName.get(fileName(f.path)) ?? []), f])
  const count = { isNew: 0, changed: 0, same: 0 }
  for (const f of added) {
    const known = byName.get(fileName(f.path)) ?? []
    const old = known.find((k) => k.path === f.path) ?? known.find((k) => isSameFile(k, f))
    count[!old ? "isNew" : old.text.trim() === f.text.trim() ? "same" : "changed"]++
    // The longer path says more about where the file is.
    const path = old && old.path.length > f.path.length ? old.path : f.path
    byName.set(fileName(f.path), [...known.filter((k) => k !== old), { path, text: f.text }])
  }
  const all = [...byName.values()].flat().sort((a, b) => a.path.localeCompare(b.path))
  return { text: joinSources({ files: all, pasted }), ...count }
}

/** The folder that was opened, or the name of a file that was opened by itself. */
const rootOf = (path: string) => path.split("/")[0]

export function sourceRoots(source: string): { name: string; isFolder: boolean; count: number }[] {
  const roots = new Map<string, { name: string; isFolder: boolean; count: number }>()
  for (const { path } of splitSources(source).files) {
    const name = rootOf(path)
    roots.set(name, { name, isFolder: path.includes("/"), count: (roots.get(name)?.count ?? 0) + 1 })
  }
  return [...roots.values()]
}

export function removeRoot(source: string, name: string): string {
  const { files, pasted } = splitSources(source)
  return joinSources({ files: files.filter((f) => rootOf(f.path) !== name), pasted })
}

const folderPath = (path: string) => path.split("/").slice(0, -1)

/**
 * The folder that each file is shown in. The part of the path that all of them share says nothing, so it is left out:
 * `solution/src/Domain/Users` becomes `Users`. When some files are right in the shared folder, its own name stays.
 */
function shownFolders(all: SourceFile[]): Map<string, string> {
  // Files that only configure models are in no folder of theirs.
  const files = all.filter((f) => !isConfiguration(f.text))
  const paths = files.map((f) => folderPath(f.path))
  const [first = [], ...others] = paths
  const differs = first.findIndex((part, i) => others.some((p) => p[i] !== part))
  const shared = differs < 0 ? first.length : differs
  const from = paths.some((p) => p.length === shared) ? Math.max(0, shared - 1) : shared
  return new Map(files.map((f, i) => [f.path, cleanFolder(paths[i].slice(from).join("/"))]))
}

export function removeFolder(source: string, folder: string): string {
  const { files, pasted } = splitSources(source)
  const shown = shownFolders(files)
  return joinSources({ files: files.filter((f) => shown.get(f.path) !== folder), pasted })
}

/** Puts each model in the folder of the file that declares it. */
export function placeInFolders(source: string, entities: RawEntity[]): RawEntity[] {
  const folders = new Map<string, string>()
  const { files } = splitSources(source)
  const shown = shownFolders(files)
  for (const { path, text } of files) {
    const folder = shown.get(path)
    for (const [, name] of stripComments(text).matchAll(
      /\b(?:class|record|interface|type|table(?:\s+if\s+not\s+exists)?)\s+(?:["`[]?\w+["`\]]?\.)?["`[]?(\w+)/gi,
    ))
      if (folder && !folders.has(name)) folders.set(name, folder)
  }
  return entities.map((e) => {
    const folder = folders.get(e.name) ?? folders.get(e.joins?.[0] ?? "")
    return folder ? { ...e, folder } : e
  })
}

/** By file extension: the languages of which several files can be read together. */
export const LANGUAGES: Record<string, string> = { cs: "C#", ts: "TypeScript", sql: "SQL" }
/** Folders and files that a tool made. They repeat the models, or have nothing to do with them. */
const GENERATED = /(?:^|\/)(?:node_modules|bin|obj|dist|build|coverage|migrations|__tests__|[\w.]+\.\w*Tests?|\.[^/]+)\/|\.(?:d|spec|test|designer|g)\.\w+$/i
const HAS_MODELS: Record<string, RegExp> = { cs: /\benum\s+\w|\{\s*get\b|\bEntityTypeBuilder</, ts: /\b(?:class|interface|enum|type)\s+\w/, sql: /\bcreate\s/i }

export const extensionOf = (path: string): string => path.slice(path.lastIndexOf(".") + 1).toLowerCase()

/** Whether a file is worth reading at all: written by a person, in a language that is known, or in the one given. */
export const isSource = (path: string, only?: string): boolean => (only ? extensionOf(path) === only : extensionOf(path) in LANGUAGES) && !GENERATED.test(path)

export const hasModels = (file: SourceFile): boolean => HAS_MODELS[extensionOf(file.path)]?.test(file.text) ?? false
