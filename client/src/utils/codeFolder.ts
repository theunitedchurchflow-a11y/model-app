import type { CodeFile } from "../engine/flow"
import { isSource } from "../engine/import/files"

/**
 * The code of a project, kept in this browser only. It is never sent anywhere. Where the browser allows it, the folder
 * itself is remembered too, so that it can be read again with one click.
 */

export interface CodeFolder {
  name: string
  /** When it was read, in milliseconds. */
  readAt: number
  files: CodeFile[]
  handle?: FileSystemDirectoryHandle
}

const MAX_FILE = 1_000_000
const MAX_TOTAL = 60_000_000
const LEAVE_OUT = /^(?:\.\w[\w.-]*|bin|obj|node_modules|packages|wwwroot|TestResults)$/i

type Picker = (options?: { id?: string; mode?: "read" }) => Promise<FileSystemDirectoryHandle>
type Listed = FileSystemDirectoryHandle & { values: () => AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle> }
type Asking = FileSystemDirectoryHandle & Partial<Record<"queryPermission" | "requestPermission", (o: { mode: "read" }) => Promise<PermissionState>>>
const picker = () => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker

/** Whether a folder can be remembered. Elsewhere it is chosen again each time. */
export const canRemember = (): boolean => picker() !== undefined

/** Opens the window of the browser to choose a folder. Null when nothing was chosen. */
export async function pickFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return (await picker()?.({ id: "code", mode: "read" })) ?? null
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return null
    throw err
  }
}

const textOf = async (file: File) => (await file.text()).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n")

function checked(files: CodeFile[]): CodeFile[] {
  if (files.length === 0) throw new Error("No C# files were found there. Choose the folder that holds your backend project.")
  return files.sort((a, b) => a.path.localeCompare(b.path))
}
function checkSize(files: File[]): void {
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_TOTAL) throw new Error("That folder holds too much code. Choose one of the folders inside it.")
}

/** Reads a folder again, after asking when the browser wants that. */
export async function readFolder(handle: FileSystemDirectoryHandle): Promise<CodeFolder> {
  const asking = handle as Asking
  if ((await asking.queryPermission?.({ mode: "read" })) === "prompt" && (await asking.requestPermission?.({ mode: "read" })) !== "granted")
    throw new Error("The browser needs your permission to read that folder.")
  const found: { path: string; file: File }[] = []
  const walk = async (folder: FileSystemDirectoryHandle, path: string): Promise<void> => {
    const inside: Promise<void>[] = []
    for await (const entry of (folder as Listed).values()) {
      const at = `${path}/${entry.name}`
      if (entry.kind === "directory") {
        if (!LEAVE_OUT.test(entry.name)) inside.push(walk(entry as FileSystemDirectoryHandle, at))
      } else if (isSource(at, "cs")) {
        inside.push(
          (entry as FileSystemFileHandle).getFile().then((file) => {
            if (file.size <= MAX_FILE) found.push({ path: at, file })
          }),
        )
      }
    }
    await Promise.all(inside)
  }
  await walk(handle, handle.name)
  checkSize(found.map((f) => f.file))
  const files = await Promise.all(found.map(async ({ path, file }) => ({ path, text: await textOf(file) })))
  return { name: handle.name, readAt: Date.now(), files: checked(files), handle }
}

/** For browsers that hand over the files of a folder instead of the folder. */
export async function readFiles(chosen: File[]): Promise<CodeFolder> {
  const wanted = chosen.filter((f) => f.size <= MAX_FILE && isSource(f.webkitRelativePath || f.name, "cs"))
  checkSize(wanted)
  const files = await Promise.all(wanted.map(async (f) => ({ path: f.webkitRelativePath || f.name, text: await textOf(f) })))
  return { name: (chosen[0]?.webkitRelativePath || chosen[0]?.name || "").split("/")[0], readAt: Date.now(), files: checked(files) }
}

/* Kept per project. A browser that blocks storage simply asks for the folder again next time. */

const STORE = "folders"
function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open("relatedb-code", 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE)
    opening.onerror = () => reject(opening.error ?? new Error("Storage is not available"))
    opening.onsuccess = () => {
      const db = opening.result
      try {
        const transaction = db.transaction(STORE, mode)
        const request = work(transaction.objectStore(STORE))
        transaction.oncomplete = () => resolve(request.result)
        transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error("Storage is full"))
      } catch (err) {
        reject(err instanceof Error ? err : new Error("Storage is not available"))
      } finally {
        db.close()
      }
    }
  })
}

export const codeFolders = {
  async get(projectId: string): Promise<CodeFolder | null> {
    try {
      return (await run<CodeFolder | undefined>("readonly", (s) => s.get(projectId))) ?? null
    } catch {
      return null
    }
  },
  /** False when it could not be kept. */
  async set(projectId: string, folder: CodeFolder): Promise<boolean> {
    try {
      await run("readwrite", (s) => s.put(folder, projectId))
      return true
    } catch {
      return false
    }
  },
  async remove(projectId: string): Promise<void> {
    try {
      await run("readwrite", (s) => s.delete(projectId))
    } catch {
      /* nothing was stored */
    }
  },
}
