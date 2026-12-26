import { detectFormat, type ImportFormat } from "../engine/import"
import { addFiles, extensionOf, hasModels, isSource, LANGUAGES, splitSources, type SourceFile } from "../engine/import/files"
import { mainLanguage, selectModels } from "../engine/import/select"

/** What fits in the box. Only the models go into it, so a whole project may be far larger. */
const MAX_BYTES = 1_000_000
const MAX_READ = 60_000_000
const EXTENSION: Partial<Record<ImportFormat, string>> = { csharp: "cs", typescript: "ts", sql: "sql" }

/** The path below the chosen folder, or only the name when files were chosen one by one. */
const pathOf = (file: File) => file.webkitRelativePath || file.name
const readText = async (file: File) => (await file.text()).replace(/\r\n/g, "\n")
const some = (n: number, what = "file") => `${n.toLocaleString("en")} ${what}${n === 1 ? "" : "s"}`

/** The models in files that were read before, as text for the box. Empty when there are none. */
export function modelsIn(files: SourceFile[]): { text: string; about: string | null } {
  const found = files.length > 0 ? selectModels(files) : []
  if (found.length === 0) return { text: "", about: null }
  return { text: addFiles("", found).text, about: `${some(found.length)} with models, from the code in the Flow view.` }
}

/** Adds what was chosen to the text that is there. Throws a message to show when that cannot be done. */
export async function addSources(source: string, chosen: File[]): Promise<{ text: string; about: string | null }> {
  const before = splitSources(source)
  const isEmpty = before.files.length === 0 && !before.pasted
  const isFolder = Boolean(chosen[0].webkitRelativePath)
  if (chosen.length === 1 && !isFolder && isEmpty) {
    if (chosen[0].size > MAX_BYTES) throw new Error("That file is larger than 1 MB. Import part of it instead.")
    return { text: await readText(chosen[0]), about: null }
  }

  // Everything in the box is read as one language, so what is there decides which files can join it.
  const format = isEmpty ? null : detectFormat(source)
  const known = before.files[0] ? extensionOf(before.files[0].path) : format ? EXTENSION[format] : undefined
  if (!isEmpty && !known) throw new Error("Files can be added to C#, TypeScript or SQL only. Clear the box first.")
  const readable = chosen.filter((f) => f.size <= MAX_BYTES && isSource(pathOf(f), known))
  if (readable.length === 0)
    throw new Error(
      known
        ? `No ${LANGUAGES[known]} files were found there. To import another language, clear the box first.`
        : "No C#, TypeScript or SQL files were found there.",
    )
  if (readable.reduce((sum, f) => sum + f.size, 0) > MAX_READ)
    throw new Error("That folder holds too much code to search. Choose one of the folders inside it.")

  const all: SourceFile[] = await Promise.all(readable.map(async (file) => ({ path: pathOf(file), text: await readText(file) })))
  const language = known ?? mainLanguage(all, Object.keys(LANGUAGES))
  const own = all.filter((f) => extensionOf(f.path) === language)
  // A file that was chosen by itself is wanted. In a folder, the models have to be told apart from the rest.
  const files = isFolder ? selectModels(own) : own.filter(hasModels)
  if (files.length === 0) throw new Error("No models were found in those files.")
  const { text, isNew, changed, same } = addFiles(source, files)
  if (text.length > MAX_BYTES) throw new Error("The models found there are more than 1 MB together. Choose one of the folders inside it.")

  const folders = new Set(files.map((f) => f.path.replace(/[^/]*$/, ""))).size
  const others = chosen.length - files.length
  const parts = [
    isNew > 0 ? `${some(isNew)} added${folders > 1 && isNew === files.length ? `, found in ${some(folders, "folder")}` : ""}.` : "",
    changed > 0 ? `${some(changed)} updated.` : "",
    same > 0 ? `${some(same)} already here.` : "",
    others > 0 ? `${some(others, "other file")} left out.` : "",
  ]
  return { text, about: parts.filter(Boolean).join(" ") }
}
