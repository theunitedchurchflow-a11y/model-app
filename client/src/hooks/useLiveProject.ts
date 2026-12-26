import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef } from "react"
import { useToast } from "../contexts/ToastContext"
import { ProjectEndpoints } from "../endpoints/project.endpoints"
import { useWorkspace } from "../stores/workspace.store"
import { ApiError, unwrap } from "../transport/http"
import { ROLE_LABEL } from "../utils/roles"
import { useApiQuery } from "./useApi"

const EVERY = 15_000

/** Asks for the project itself, because an API older than this page also answers 404 to the question about access. */
const isGone = (id: string): Promise<boolean> =>
  ProjectEndpoints.fetchById(id).then(
    () => false,
    (err: unknown) => err instanceof ApiError && err.statusCode === 404,
  )

/** Keeps the open project up to date with what others save, and with what this person may do. Pauses while the tab is hidden. */
export function useLiveProject(id: string): void {
  const { notify } = useToast()
  const client = useQueryClient()
  const role = useWorkspace((s) => s.role)
  const saveState = useWorkspace((s) => s.saveState)

  useApiQuery(
    ["project-access", id],
    async () => {
      try {
        const res = await ProjectEndpoints.access(id)
        const now = unwrap(res)
        const s = useWorkspace.getState()
        // Unsaved edits are joined with newer ones by the save itself.
        const newer = s.saveState === "saved" && now.revision > s.revision
        if (s.projectId === id && (newer || now.role !== s.role)) s.accept(unwrap(await ProjectEndpoints.fetchById(id)))
        return res
      } catch (err) {
        const missing = err instanceof ApiError && err.statusCode === 404 && (await isGone(id))
        const s = useWorkspace.getState()
        if (missing && s.projectId === id) s.setSaveState("gone")
        throw err
      }
    },
    { staleTime: 5_000, refetchInterval: EVERY, refetchOnWindowFocus: true, enabled: saveState !== "gone" },
  )

  // A refused save may mean that the access was changed a moment ago.
  useEffect(() => {
    if (saveState === "failed") void client.invalidateQueries({ queryKey: ["project-access", id] })
  }, [client, id, saveState])

  const before = useRef(role)
  useEffect(() => {
    if (before.current !== role) notify(`Your access to this project changed: ${ROLE_LABEL[role].toLowerCase()}`, "info")
    before.current = role
  }, [role, notify])
}
