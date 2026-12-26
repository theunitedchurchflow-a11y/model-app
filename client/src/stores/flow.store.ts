import { create } from "zustand"
import type { CodeFile, CodeMap } from "../engine/flow"
import { codeFolders, pickFolder, readFiles, readFolder, type CodeFolder } from "../utils/codeFolder"
import { errorMessage } from "../utils/errors"

/** What the Flow view shows: the code that was opened for this project, and where the reader is in it. */

export type FlowMode = "requests" | "repositories"
export type FlowFilter = "all" | "command" | "query" | "attention"

interface FlowState {
  projectId: string | null
  status: "none" | "loading" | "reading" | "ready"
  map: CodeMap | null
  /** Null for the example. */
  folder: CodeFolder | null
  isKept: boolean
  error: string | null
  /** What was different the last time that the folder was read again. */
  news: string | null

  mode: FlowMode
  filter: FlowFilter
  flowId: string | null
  /** The step that is explained. */
  step: number | null
  methodId: string | null
  playing: boolean
  /** Leaves out the steps that do not touch the database. */
  onlyDatabase: boolean
  /** Rows in a table, for the estimates. */
  rows: number

  load: (projectId: string) => Promise<void>
  /** Asks which folder, or takes the files that were chosen in another way. */
  openFolder: (files?: File[]) => Promise<void>
  readAgain: () => Promise<void>
  showSample: () => Promise<void>
  forget: () => Promise<void>
  setMode: (mode: FlowMode) => void
  setFilter: (filter: FlowFilter) => void
  openFlow: (id: string | null, step?: number | null) => void
  openMethod: (id: string | null) => void
  setStep: (step: number | null) => void
  setPlaying: (playing: boolean) => void
  setOnlyDatabase: (on: boolean) => void
  setRows: (rows: number) => void
}

const CLOSED = { flowId: null, step: null, methodId: null, playing: false }
const EMPTY = { status: "none" as const, map: null, folder: null, isKept: false, error: null, news: null, ...CLOSED }

/** Reads the code beside the page. Thousands of files take a second or two. */
function mapOf(files: CodeFile[]): Promise<CodeMap> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../engine/flow/worker.ts", import.meta.url), { type: "module" })
    const end = () => worker.terminate()
    worker.onmessage = (e: MessageEvent<{ map: CodeMap } | { error: string }>) => {
      end()
      if ("map" in e.data) resolve(e.data.map)
      else reject(new Error(e.data.error))
    }
    worker.onerror = () => {
      end()
      reject(new Error("The code could not be read"))
    }
    worker.postMessage(files)
  })
}

const some = (n: number, what: string) => `${n.toLocaleString("en")} ${what}${n === 1 ? "" : "s"}`

/** What is different in the files, in a sentence. */
function newsOf(before: CodeFile[], after: CodeFile[]): string {
  const old = new Map(before.map((f) => [f.path, f.text]))
  const added = after.filter((f) => !old.has(f.path)).length
  const changed = after.filter((f) => old.has(f.path) && old.get(f.path) !== f.text).length
  const paths = new Set(after.map((f) => f.path))
  const gone = before.filter((f) => !paths.has(f.path)).length
  const parts = [added > 0 && `${some(added, "new file")}`, changed > 0 && `${some(changed, "changed file")}`, gone > 0 && `${some(gone, "file")} removed`]
  return parts.some(Boolean) ? `${parts.filter(Boolean).join(", ")}.` : "Nothing changed since the last time."
}

export const useFlow = create<FlowState>()((set, get) => {
  /** Shows a folder, and keeps it for next time. What was open stays open when it is still there. */
  const show = async (folder: CodeFolder, isRefresh: boolean) => {
    const { projectId, folder: before } = get()
    const map = await mapOf(folder.files)
    if (map.flows.length === 0 && map.repositories.length === 0)
      throw new Error("No requests were found in that code. This view reads C# projects that use MediatR: classes that implement IRequestHandler.")
    if (get().projectId !== projectId) return
    set((s) => ({
      ...(isRefresh ? { flowId: map.flows.some((f) => f.id === s.flowId) ? s.flowId : null, step: null, playing: false } : CLOSED),
      status: "ready",
      map,
      folder,
      news: isRefresh && before ? newsOf(before.files, folder.files) : null,
      error: null,
    }))
    if (projectId) set({ isKept: await codeFolders.set(projectId, folder) })
  }
  /** Runs something that reads code, and says what went wrong when it fails. */
  const reading = async (work: () => Promise<void>) => {
    const was = get().status
    set({ status: "reading", error: null })
    try {
      await work()
    } catch (err) {
      set({ status: get().map ? "ready" : "none", error: errorMessage(err) })
    } finally {
      if (get().status === "reading") set({ status: was === "reading" ? "none" : was })
    }
  }

  return {
    projectId: null,
    ...EMPTY,
    mode: "requests",
    filter: "all",
    onlyDatabase: false,
    rows: 10_000,

    load: async (projectId) => {
      if (get().projectId === projectId) return
      set({ projectId, ...EMPTY, status: "loading" })
      const folder = await codeFolders.get(projectId)
      if (get().projectId !== projectId) return
      if (!folder) return set({ status: "none" })
      try {
        const map = await mapOf(folder.files)
        if (get().projectId === projectId) set({ status: "ready", map, folder, isKept: true })
      } catch (err) {
        if (get().projectId === projectId) set({ status: "none", error: errorMessage(err) })
      }
    },
    openFolder: async (files) => {
      if (files) return reading(async () => show(await readFiles(files), get().folder !== null))
      try {
        const handle = await pickFolder()
        if (handle) await reading(async () => show(await readFolder(handle), handle.name === get().folder?.name))
      } catch (err) {
        set({ error: errorMessage(err) })
      }
    },
    readAgain: async () => {
      const handle = get().folder?.handle
      if (handle) await reading(async () => show(await readFolder(handle), true))
      else await get().openFolder()
    },
    showSample: () =>
      reading(async () => {
        const { SAMPLE } = await import("../engine/flow/sample")
        const map = await mapOf(SAMPLE)
        set({ ...EMPTY, status: "ready", map })
      }),
    forget: async () => {
      const { projectId, folder } = get()
      set(EMPTY)
      if (projectId && folder) await codeFolders.remove(projectId)
    },
    setMode: (mode) => set({ mode, playing: false, step: null }),
    setFilter: (filter) => set({ filter }),
    openFlow: (flowId, step = null) => set({ mode: "requests", flowId, step, playing: false }),
    openMethod: (methodId) => set({ mode: "repositories", methodId, playing: false }),
    setStep: (step) => set({ step }),
    setPlaying: (playing) => set({ playing }),
    setOnlyDatabase: (onlyDatabase) => set({ onlyDatabase, step: null, playing: false }),
    setRows: (rows) => set({ rows }),
  }
})
