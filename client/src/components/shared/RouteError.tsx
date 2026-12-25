import { useRouteError } from "react-router-dom"
import { Button } from "./Button"
import { EmptyState } from "./States"

/** The last safety net. Work in the workspace is saved as it happens, so reloading is safe. */
export function RouteError() {
  const error = useRouteError()
  const stale = error instanceof Error && /dynamically imported module|importing a module/i.test(error.message)
  return (
    <EmptyState
      className="h-full justify-center"
      title={stale ? "A new version is available" : "Something broke on this page"}
      action={
        <>
          <Button variant="primary" data-cy="error-reload" onClick={() => window.location.reload()}>
            Reload the page
          </Button>
          <Button data-cy="error-home" onClick={() => window.location.assign("/")}>
            Go to projects
          </Button>
        </>
      }
    >
      {stale ? "Reload to continue." : "Your saved projects are safe. Reload, and if it happens again go back to your projects."}
    </EmptyState>
  )
}
