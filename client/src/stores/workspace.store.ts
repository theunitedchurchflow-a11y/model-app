import { create } from "zustand"
import { withPositions } from "../components/canvas/layout"
import type { RowRef } from "../engine/linking"
import type { ProjectDoc } from "../engine/types"
import { emptyDoc } from "../engine/types"
import type { Project } from "../types/domain.types"
import { plain } from "../utils/match"

export type Selection = { kind: "entity" | "relationship"; id: string } | null
export type WorkspaceView = "diagram" | "data" | "query" | "code" | "issues"
export type SaveState = "saved" | "waiting" | "saving" | "failed" | "conflict"

const HISTORY = 100
/** Repeated edits to one thing within this time become a single undo step, so typing a name is one undo. */
const COALESCE_MS = 1200

interface WorkspaceState {
  projectId: string | null
  /** The lesson whose practice model is loaded. Never set together with `projectId`. */
  lessonId: string | null
  name: string
  description: string
  revision: number
  doc: ProjectDoc
  past: ProjectDoc[]
  future: ProjectDoc[]
  lastEdit: { key: string; at: number } | null
  selection: Selection
  /** Typed in the search beside the models. Every view follows it. */
  search: string
  view: WorkspaceView
  /** The record being followed in the Data view. */
  activeRow: RowRef | null
  saveState: SaveState
  /** Counts edits, so that a save can tell whether anything changed while it was running. */
  version: number

  open: (project: Project) => void
  /** Loads a model that belongs to no project, for a lesson. Nothing is saved. */
  practise: (lessonId: string, doc: ProjectDoc) => void
  close: () => void
  edit: (change: (doc: ProjectDoc) => ProjectDoc, key?: string) => void
  undo: () => void
  redo: () => void
  select: (selection: Selection) => void
  setSearch: (search: string) => void
  setView: (view: WorkspaceView) => void
  setActiveRow: (row: RowRef | null) => void
  describe: (patch: { name?: string; description?: string }) => void
  setSaveState: (state: SaveState, revision?: number) => void
}

const blank = {
  projectId: null,
  lessonId: null,
  name: "",
  description: "",
  revision: 0,
  doc: emptyDoc(),
  past: [],
  future: [],
  lastEdit: null,
  selection: null,
  search: "",
  view: "diagram" as const,
  activeRow: null,
  saveState: "saved" as const,
  version: 0,
}

/** Drops a selection whose target no longer exists, for example after an undo. */
function stillThere(doc: ProjectDoc, selection: Selection): Selection {
  if (!selection) return null
  const list: { id: string }[] = selection.kind === "entity" ? doc.entities : doc.relationships
  return list.some((x) => x.id === selection.id) ? selection : null
}

/** Drops a selection that the search leaves out, so that the views show what was searched for. */
function stillFound(doc: ProjectDoc, selection: Selection, search: string): Selection {
  if (!selection || !plain(search)) return selection
  const entity = selection.kind === "entity" ? doc.entities.find((e) => e.id === selection.id) : undefined
  return entity && plain(entity.name).includes(plain(search)) ? selection : null
}

const rowStillThere = (doc: ProjectDoc, row: RowRef | null) => (row && doc.records[row.entityId]?.some((r) => r.id === row.rowId) ? row : null)

/** The open project. Server data lives in the query cache; this holds what is being edited. */
export const useWorkspace = create<WorkspaceState>((set, get) => {
  const show = (doc: ProjectDoc, history: Pick<WorkspaceState, "past" | "future" | "lastEdit">) => {
    const s = get()
    set({
      doc,
      ...history,
      selection: stillThere(doc, s.selection),
      activeRow: rowStillThere(doc, s.activeRow),
      version: s.version + 1,
      saveState: s.saveState === "conflict" ? "conflict" : "waiting",
    })
  }
  return {
    ...blank,
    open: (p) => set({ ...blank, projectId: p.id, name: p.name, description: p.description, revision: p.revision, doc: withPositions(p.doc) }),
    practise: (lessonId, doc) => set({ ...blank, lessonId, doc: withPositions(doc) }),
    close: () => set(blank),
    edit: (change, key) => {
      const s = get()
      const next = change(s.doc)
      if (next === s.doc) return
      const now = Date.now()
      const merge = key !== undefined && s.lastEdit?.key === key && now - s.lastEdit.at < COALESCE_MS
      show(withPositions(next), {
        past: merge ? s.past : [...s.past, s.doc].slice(-HISTORY),
        future: [],
        lastEdit: key === undefined ? null : { key, at: now },
      })
    },
    undo: () => {
      const { past, future, doc } = get()
      const previous = past.at(-1)
      if (previous) show(previous, { past: past.slice(0, -1), future: [doc, ...future], lastEdit: null })
    },
    redo: () => {
      const { past, future, doc } = get()
      if (future[0]) show(future[0], { past: [...past, doc], future: future.slice(1), lastEdit: null })
    },
    select: (selection) => set({ selection }),
    setSearch: (search) => set((s) => ({ search, selection: stillFound(s.doc, s.selection, search) })),
    setView: (view) => set({ view }),
    setActiveRow: (activeRow) => set({ activeRow }),
    describe: (patch) => set((s) => ({ ...patch, version: s.version + 1, saveState: s.saveState === "conflict" ? "conflict" : "waiting" })),
    setSaveState: (saveState, revision) => set(revision === undefined ? { saveState } : { saveState, revision }),
  }
})
