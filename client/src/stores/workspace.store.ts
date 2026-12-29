import { create } from "zustand"
import { withPositions } from "../components/canvas/layout"
import type { RowRef } from "../engine/linking"
import { mergeProjects, sameData, type ProjectText } from "../engine/merge"
import type { ProjectDoc } from "../engine/types"
import { emptyDoc } from "../engine/types"
import type { Project, ProjectRole } from "../types/domain.types"
import { plain } from "../utils/match"

export type Selection = { kind: "entity" | "relationship"; id: string } | null
export type WorkspaceView = "diagram" | "data" | "query" | "flow" | "code" | "stories" | "issues"
/** `gone`: the project was deleted, or this person can no longer open it. Nothing can be saved any more. */
export type SaveState = "saved" | "waiting" | "saving" | "failed" | "gone"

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
  /** What this person may do. A lesson belongs to whoever takes it. */
  role: ProjectRole
  /** The project as the server had it at `revision`. Edits of two people are told apart by comparing with it. */
  base: ProjectText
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
  setSaveState: (state: SaveState) => void
  /** After a save: `content` is on the server now. `version` tells whether anything was edited since. */
  saved: (revision: number, content: ProjectText, version: number) => void
  /** Takes in what someone else saved, and keeps the edits made here that are not saved yet. */
  accept: (project: Project) => void
}

const nothing: ProjectText = { name: "", description: "", doc: emptyDoc() }

const blank = {
  projectId: null,
  lessonId: null,
  name: "",
  description: "",
  revision: 0,
  role: "owner" as const,
  base: nothing,
  doc: nothing.doc,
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

const textOf = (p: ProjectText): ProjectText => ({ name: p.name, description: p.description, doc: withPositions(p.doc) })

const rowStillThere = (doc: ProjectDoc, row: RowRef | null) => (row && doc.records[row.entityId]?.some((r) => r.id === row.rowId) ? row : null)

/** The open project. Server data lives in the query cache; this holds what is being edited. */
export const useWorkspace = create<WorkspaceState>((set, get) => {
  const mayEdit = () => get().role !== "viewer"
  const unsaved = (s: WorkspaceState): SaveState => (s.saveState === "gone" ? "gone" : "waiting")
  const show = (doc: ProjectDoc, history: Pick<WorkspaceState, "past" | "future" | "lastEdit">) => {
    const s = get()
    set({
      doc,
      ...history,
      selection: stillThere(doc, s.selection),
      activeRow: rowStillThere(doc, s.activeRow),
      version: s.version + 1,
      saveState: unsaved(s),
    })
  }
  return {
    ...blank,
    open: (p) => {
      const base = textOf(p)
      set({ ...blank, projectId: p.id, revision: p.revision, role: p.role, base, ...base })
    },
    practise: (lessonId, doc) => set({ ...blank, lessonId, doc: withPositions(doc) }),
    close: () => set(blank),
    edit: (change, key) => {
      if (!mayEdit()) return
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
      if (previous && mayEdit()) show(previous, { past: past.slice(0, -1), future: [doc, ...future], lastEdit: null })
    },
    redo: () => {
      const { past, future, doc } = get()
      if (future[0] && mayEdit()) show(future[0], { past: [...past, doc], future: future.slice(1), lastEdit: null })
    },
    select: (selection) => set({ selection }),
    setSearch: (search) => set((s) => ({ search, selection: stillFound(s.doc, s.selection, search) })),
    setView: (view) => set({ view }),
    setActiveRow: (activeRow) => set({ activeRow }),
    describe: (patch) => mayEdit() && set((s) => ({ ...patch, version: s.version + 1, saveState: unsaved(s) })),
    setSaveState: (saveState) => set({ saveState }),
    saved: (revision, base, version) => set((s) => (revision > s.revision ? { revision, base, saveState: s.version === version ? "saved" : unsaved(s) } : {})),
    accept: (p) => {
      const s = get()
      if (p.id !== s.projectId || p.revision < s.revision) return
      // Someone who may no longer edit goes back to what is saved. Otherwise there is nothing new in the same revision.
      const reset = p.role === "viewer" && s.saveState !== "saved"
      if (p.revision === s.revision && !reset) return set({ role: p.role })
      const theirs = textOf(p)
      const merged = reset ? theirs : textOf(mergeProjects(s.base, s, theirs))
      const saveState = sameData(merged, theirs) ? "saved" : "waiting"
      const { name, description } = merged
      set({ name, description, role: p.role, revision: p.revision, base: theirs, saveState })
      if (sameData(merged.doc, s.doc)) return
      // Undoing past this point would also take back what the others did.
      show(merged.doc, { past: [], future: [], lastEdit: null })
      set({ saveState })
    },
  }
})

/** False for someone who may only look. The store then ignores edits, and the controls for them are not shown. */
export const useCanEdit = (): boolean => useWorkspace((s) => s.role !== "viewer")
