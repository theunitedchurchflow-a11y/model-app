import type { ProjectDoc } from "./types"

/** Folders for the generated files. A folder exists for as long as a file is in it, so there are never empty ones to tidy up. */

const MAX_LENGTH = 120

/** A path that is safe to unzip anywhere: no drive, no `..`, and nothing Windows refuses. */
export const cleanFolder = (path: string): string =>
  path
    .split(/[\\/]+/)
    .map((part) =>
      part
        .replace(/[<>:"|?*]/g, "")
        .replace(/[. ]+$/, "")
        .trim(),
    )
    .filter(Boolean)
    .join("/")
    .slice(0, MAX_LENGTH)
    .replace(/[/. ]+$/, "")

const without = (folders: Record<string, string>, gone: (key: string, folder: string) => boolean) =>
  Object.fromEntries(Object.entries(folders).filter(([key, folder]) => !gone(key, folder)))

export function moveFile(doc: ProjectDoc, key: string, folder: string | null): ProjectDoc {
  if ((doc.folders?.[key] ?? null) === folder) return doc
  const rest = without(doc.folders ?? {}, (k) => k === key)
  return { ...doc, folders: folder ? { ...rest, [key]: folder } : rest }
}

/** Creates or changes a folder. Files in it that were not on offer, such as those of another language, follow a new name. */
export function saveFolder(doc: ProjectDoc, o: { from: string | null; to: string; offered: string[]; chosen: string[] }): ProjectDoc {
  const kept = without(doc.folders ?? {}, (key, folder) => folder === o.from && o.offered.includes(key) && !o.chosen.includes(key))
  const renamed = Object.entries(kept).map(([key, folder]) => [key, folder === o.from ? o.to : folder])
  return { ...doc, folders: { ...Object.fromEntries(renamed), ...Object.fromEntries(o.chosen.map((key) => [key, o.to])) } }
}

/** The files stay. They go back to the top of the list. */
export const removeFolder = (doc: ProjectDoc, name: string): ProjectDoc => ({ ...doc, folders: without(doc.folders ?? {}, (_, folder) => folder === name) })

/** From a file in `folder` to `path`, the way an import writes it. */
export function relativePath(folder: string, path: string): string {
  const [from, to] = [folder.split("/").filter(Boolean), path.split("/")]
  let shared = 0
  while (shared < from.length && shared < to.length - 1 && from[shared] === to[shared]) shared++
  const up = "../".repeat(from.length - shared)
  return `${up || "./"}${to.slice(shared).join("/")}`
}
