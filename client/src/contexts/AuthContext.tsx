import { useQueryClient } from "@tanstack/react-query"
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { AuthEndpoints } from "../endpoints/auth.endpoints"
import { saveOpenProject } from "../hooks/useAutosave"
import { ApiError, unwrap } from "../transport/http"
import { session } from "../transport/session"
import type { Session, User } from "../types/domain.types"
import { errorMessage } from "../utils/errors"

type AuthState = { status: "loading" } | { status: "signed-out" } | { status: "signed-in"; user: User } | { status: "unreachable"; message: string }

interface AuthValue {
  state: AuthState
  user: User | null
  begin: (session: Session) => void
  signOut: () => Promise<void>
  retry: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const [state, setState] = useState<AuthState>(() => (session.token() ? { status: "loading" } : { status: "signed-out" }))
  const [attempt, setAttempt] = useState(0)

  useEffect(
    () =>
      session.onExpired(() => {
        client.clear()
        setState({ status: "signed-out" })
      }),
    [client],
  )

  useEffect(() => {
    if (!session.token()) return
    let current = true
    client // through the query client, so that a brief outage is retried like every other read
      .fetchQuery({ queryKey: ["me"], queryFn: async () => unwrap(await AuthEndpoints.me()) })
      .then((user) => current && setState({ status: "signed-in", user }))
      .catch((err: unknown) => {
        // A 401 has already ended the session. Anything else says nothing about it, so the learner stays signed in.
        if (current && !(err instanceof ApiError && err.statusCode === 401)) setState({ status: "unreachable", message: errorMessage(err) })
      })
    return () => {
      current = false
    }
  }, [attempt, client])

  const begin = useCallback(
    (started: Session) => {
      client.clear()
      session.start(started.token)
      setState({ status: "signed-in", user: started.user })
    },
    [client],
  )
  const signOut = useCallback(async () => {
    await saveOpenProject(client) // while the session is still valid
    await AuthEndpoints.logout().catch(() => undefined)
    session.end()
    client.clear()
    setState({ status: "signed-out" })
  }, [client])
  const retry = useCallback(() => {
    setState({ status: "loading" })
    setAttempt((n) => n + 1)
  }, [])

  const value = useMemo(() => ({ state, user: state.status === "signed-in" ? state.user : null, begin, signOut, retry }), [state, begin, signOut, retry])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error("useAuth needs AuthProvider")
  return value
}
