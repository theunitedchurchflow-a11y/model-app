import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { useCallback, useEffect } from "react"
import { useToast } from "../contexts/ToastContext"
import { ProjectEndpoints } from "../endpoints/project.endpoints"
import { useWorkspace } from "../stores/workspace.store"
import { ApiError, unwrap } from "../transport/http"
import type { Project } from "../types/domain.types"

const DELAY = 900
const RETRY = 10_000

/** Saves run one after another. The newest revision is remembered per project, even after its page is closed. */
let queue: Promise<unknown> = Promise.resolve()
const revisions = new Map<string, number>()

/** Resolves when nothing is being saved. A project is fetched only after this, or it could come back as an older copy. */
export const savesSettled = (): Promise<unknown> => queue

/** False for a copy older than one already saved from this tab. Opening it would let the next edit undo that work. */
export const isCurrent = (project: Project): boolean => project.revision >= (revisions.get(project.id) ?? 0)

/** Resolves to false when there was something to save and it could not be saved. */
export function saveOpenProject(client: QueryClient): Promise<boolean> {
  const s = useWorkspace.getState()
  if (!s.projectId || s.saveState === "saved") return Promise.resolve(true)
  if (s.saveState === "conflict") return Promise.resolve(false)
  const { projectId, version } = s
  s.setSaveState("saving")
  const content = { name: s.name, description: s.description, doc: s.doc }
  const run = async (): Promise<boolean> => {
    const isOpen = () => useWorkspace.getState().projectId === projectId
    try {
      const saved = unwrap(await ProjectEndpoints.save(projectId, { ...content, revision: Math.max(s.revision, revisions.get(projectId) ?? 0) }))
      revisions.set(projectId, saved.revision)
      client.setQueryData<Project>(["project", projectId], (old) => old && { ...old, ...content, ...saved })
      const now = useWorkspace.getState()
      if (isOpen()) now.setSaveState(now.version === version ? "saved" : "waiting", saved.revision)
      return true
    } catch (err) {
      if (isOpen()) useWorkspace.getState().setSaveState(err instanceof ApiError && err.statusCode === 409 ? "conflict" : "failed")
      return false
    }
  }
  const result = queue.then(run)
  queue = result
  return result
}

/** Saves the open project shortly after each change. A stale copy never overwrites a newer one: the server refuses it. */
export function useAutosave() {
  const client = useQueryClient()
  const { notify } = useToast()
  const version = useWorkspace((s) => s.version)
  const saveState = useWorkspace((s) => s.saveState)

  useEffect(() => {
    if (saveState !== "waiting" && saveState !== "failed") return
    const timer = setTimeout(() => void saveOpenProject(client), saveState === "failed" ? RETRY : DELAY)
    return () => clearTimeout(timer)
  }, [client, version, saveState])

  // Leaving with unsaved work: the browser asks first.
  useEffect(() => {
    if (saveState === "saved") return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [saveState])

  /** For leaving the page: sends what is left, and refreshes the project list once it has arrived. */
  return useCallback(() => {
    const { name } = useWorkspace.getState()
    void saveOpenProject(client).then((saved) => {
      if (!saved) notify(`Your last changes to ${name} could not be saved`, "error")
      void client.invalidateQueries({ queryKey: ["projects"] })
    })
  }, [client, notify])
}
