import { Link } from "react-router-dom"
import { buttonClass } from "../../components/shared/Button"
import { EmptyState } from "../../components/shared/States"

export default function NotFoundPage() {
  return (
    <EmptyState
      className="h-full justify-center"
      title="This page does not exist"
      action={
        <Link to="/" data-cy="not-found-home" className={buttonClass("primary")}>
          Go to projects
        </Link>
      }
    >
      The address may be mistyped, or the page has moved.
    </EmptyState>
  )
}
