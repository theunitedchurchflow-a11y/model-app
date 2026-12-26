import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { useCallback, useEffect } from "react"
import { useToast } from "../contexts/ToastContext"
import { ProjectEndpoints } from "../endpoints/project.endpoints"
import { mergeProjects, type ProjectText } from "../engine/merge"
import { useWorkspace } from "../stores/workspace.store"
import { ApiError, unwrap } from "../transport/http"
import type { Project } from "../types/domain.types"

const DELAY = 900
const RETRY = 10_000
/** How often one save starts again because others keep saving at the same moment. */
const JOINS = 4

/** Saves run one after another. The last one is remembered per project, even after its page is closed. */
let queue: Promise<unknown> = Promise.resolve()
const last = new Map<string, { revision: number; content: ProjectText }>()

/** Resolves when nothing is being saved. A project is fetched only after this, or it could come back as an older copy. */
export const savesSettled = (): Promise<unknown> => queue

/** False for a copy older than one already saved from this tab. Opening it would let the next edit undo that work. */
export const isCurrent = (project: Project): boolean => project.revision >= (last.get(project.id)?.revision ?? 0)

/** Resolves to false when there was something to save and it could not be saved. */
export function saveOpenProject(client: QueryClient): Promise<boolean> {
  const s = useWorkspace.getState()
  // When the project is gone, the page has already said that nothing can be saved.
  if (!s.projectId || s.saveState === "saved" || s.saveState === "gone") return Promise.resolve(true)
  const { projectId } = s
  s.setSaveState("saving")
  const textOf = ({ name, description, doc }: ProjectText): ProjectText => ({ name, description, doc })
  const run = async (): Promise<boolean> => {
    const open = () => (useWorkspace.getState().projectId === projectId ? useWorkspace.getState() : null)
    let { version } = s
    let mine = textOf(s)
    const before = last.get(projectId)
    let from = before && before.revision > s.revision ? before : { revision: s.revision, content: s.base }
    try {
      for (let round = 1; ; round++) {
        try {
          const saved = unwrap(await ProjectEndpoints.save(projectId, { ...mine, revision: from.revision }))
          last.set(projectId, { revision: saved.revision, content: mine })
          client.setQueryData<Project>(["project", projectId], (old) => old && { ...old, ...mine, ...saved })
          open()?.saved(saved.revision, mine, version)
          return true
        } catch (err) {
          if (!(err instanceof ApiError && err.statusCode === 409) || round === JOINS) throw err
          // Someone else saved in the meantime. Their changes and these are joined, then saved together.
          const theirs = unwrap(await ProjectEndpoints.fetchById(projectId))
          const page = open()
          if (page) {
            page.accept(theirs)
            const now = useWorkspace.getState()
            if (now.saveState === "saved") return true
            now.setSaveState("saving")
            mine = textOf(now)
            version = now.version
          } else mine = mergeProjects(from.content, mine, theirs)
          from = { revision: theirs.revision, content: textOf(theirs) }
        }
      }
    } catch (err) {
      open()?.setSaveState(err instanceof ApiError && err.statusCode === 404 ? "gone" : "failed")
      return false
    }
  }
  const result = queue.then(run)
  queue = result
  return result
}

/** Saves the open project shortly after each change. A stale copy never overwrites a newer one: the server refuses it, and the two are joined. */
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
    if (saveState === "saved" || saveState === "gone") return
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
