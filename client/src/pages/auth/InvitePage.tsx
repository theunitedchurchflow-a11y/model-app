import { useEffect } from "react"
import { Link, Navigate, useParams } from "react-router-dom"
import { Button, buttonClass } from "../../components/shared/Button"
import { EmptyState, ErrorState, FullPageLoader } from "../../components/shared/States"
import { useAuth } from "../../contexts/AuthContext"
import { useAcceptInvitation, useInvitation } from "../../hooks/useInvitations"
import { ApiError } from "../../transport/http"
import type { InvitedState } from "../../types/domain.types"

/** Where the link in an invitation leads: through signing up or in if needed, and then to the project. */
export default function InvitePage() {
  const { token = "" } = useParams()
  const { state, signOut, retry } = useAuth()
  const invitation = useInvitation(token)
  const { data } = invitation

  if (state.status === "unreachable") return <ErrorState className="h-full justify-center" message={state.message} onRetry={retry} />
  if (invitation.error) {
    // Anything but an answer about the link itself, such as a server that is down, may pass.
    const status = invitation.cause instanceof ApiError ? invitation.cause.statusCode : 0
    if (status === 422) return <Gone message="The link is not complete. Open it again from the email." />
    if (status === 404) return <Gone message={invitation.error} />
    return <ErrorState className="h-full justify-center" message={invitation.error} onRetry={invitation.refresh} />
  }
  if (state.status === "loading" || !data) return <FullPageLoader />
  if (state.status === "signed-out") {
    const invited: InvitedState = { from: `/invite/${token}`, invited: { email: data.email, projectName: data.projectName } }
    return <Navigate to={data.hasAccount ? "/sign-in" : "/sign-up"} replace state={invited} />
  }
  if (state.user.email !== data.email)
    return (
      <EmptyState
        className="h-full justify-center"
        title="This invitation is for someone else"
        action={
          <>
            <Button variant="primary" data-cy="invite-switch" onClick={() => void signOut()}>
              Continue as {data.email}
            </Button>
            <Link to="/" className={buttonClass("secondary")}>
              Go to my projects
            </Link>
          </>
        }
      >
        “{data.projectName}” was shared with {data.email}, but you are signed in as {state.user.email}.
      </EmptyState>
    )
  return <Accept token={token} />
}

function Accept({ token }: { token: string }) {
  const { run, error } = useAcceptInvitation()
  useEffect(() => run(token), [run, token])
  return error ? <Gone message={error} /> : <FullPageLoader />
}

const Gone = ({ message }: { message: string }) => (
  <EmptyState
    className="h-full justify-center"
    title="This invitation can’t be used"
    action={
      <Link to="/" data-cy="invite-home" className={buttonClass("primary")}>
        Go to RelateDB
      </Link>
    }
  >
    {message}
  </EmptyState>
)
