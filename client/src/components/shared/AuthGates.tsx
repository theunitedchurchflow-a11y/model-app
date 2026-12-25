import { Navigate, Outlet, useLocation } from "react-router-dom"
import { useAuth } from "../../contexts/AuthContext"
import { ErrorState, FullPageLoader } from "./States"

export function RequireAuth() {
  const { state, retry } = useAuth()
  const location = useLocation()
  if (state.status === "loading") return <FullPageLoader />
  if (state.status === "unreachable") return <ErrorState className="h-full justify-center" message={state.message} onRetry={retry} />
  if (state.status === "signed-out") return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />
  return <Outlet />
}

export function RedirectIfSignedIn() {
  const { state } = useAuth()
  const from = (useLocation().state as { from?: string } | null)?.from
  if (state.status === "loading") return <FullPageLoader />
  if (state.status === "signed-in") return <Navigate to={from ?? "/"} replace />
  return <Outlet />
}
