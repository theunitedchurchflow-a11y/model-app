import { Copy, Ellipsis, FolderOpen, LogOut, Plus, Search, Trash2 } from "lucide-react"
import { memo, useState } from "react"
import { Link } from "react-router-dom"
import { useAuth } from "../../contexts/AuthContext"
import { useDebounce } from "../../hooks/useDebounce"
import { useLeaveProject } from "../../hooks/useMembers"
import { useDeleteProject, useDuplicateProject, useProjects } from "../../hooks/useProjects"
import type { ProjectSummary } from "../../types/domain.types"
import { fullDate, timeAgo } from "../../utils/formatDate"
import { ROLE_LABEL } from "../../utils/roles"
import { Button, IconButton } from "../shared/Button"
import { Badge } from "../shared/Display"
import { Input } from "../shared/Field"
import { Menu } from "../shared/Menu"
import { ConfirmDialog } from "../shared/Modal"
import { Pagination } from "../shared/Navigation"
import { EmptyState, QueryState, Skeleton } from "../shared/States"

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

export function ProjectList({ onNew }: { onNew: () => void }) {
  const [search, setSearch] = useState("")
  const settled = useDebounce(search.trim())
  const projects = useProjects(settled)
  const duplicate = useDuplicateProject()
  const remove = useDeleteProject()
  const { user } = useAuth()
  const leave = useLeaveProject()
  /** The project to delete, or for one of someone else, to leave. */
  const [parting, setParting] = useState<ProjectSummary | null>(null)
  const own = parting?.role === "owner"
  const part = () => {
    if (!parting || !user) return
    const onSettled = () => setParting(null)
    if (own) remove.run(parting.id, { onSettled })
    else leave.run({ projectId: parting.id, userId: user.id }, { onSettled })
  }
  const searchable = settled !== "" || (projects.meta?.total ?? 0) > 5
  return (
    <section aria-labelledby="projects-title">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="projects-title" className="text-lg font-semibold tracking-tight">
          Recent projects
        </h2>
        {(searchable || search !== "") && (
          <div className="relative w-full sm:w-64">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-2.5 size-4 text-fg-faint" />
            <Input
              aria-label="Find a project"
              data-cy="find-project"
              placeholder="Find a project"
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        )}
      </header>
      <div className="overflow-hidden rounded-xl border bg-surface">
        <QueryState
          loading={projects.loading}
          error={projects.error}
          empty={projects.items.length === 0}
          onRetry={projects.refresh}
          skeleton={
            <div className="space-y-4 p-4">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-9" />
              ))}
            </div>
          }
          whenEmpty={
            settled ? (
              <EmptyState title={`Nothing matches “${settled}”`}>Check the spelling, or search for a shorter part of the name.</EmptyState>
            ) : (
              <EmptyState
                icon={<FolderOpen />}
                title="No projects yet"
                action={
                  <Button data-cy="empty-new-project" icon={<Plus className="size-4" />} onClick={onNew}>
                    Create a project
                  </Button>
                }
              >
                Create one from scratch, import code you already have, or open an example below.
              </EmptyState>
            )
          }
        >
          <ul className="divide-y">
            {projects.items.map((p) => (
              <ProjectRow key={p.id} project={p} onDuplicate={duplicate.run} onPart={setParting} />
            ))}
          </ul>
        </QueryState>
      </div>
      <div className="mt-3">
        <Pagination meta={projects.meta} onChange={projects.goToPage} />
      </div>
      <ConfirmDialog
        open={parting !== null}
        onClose={() => setParting(null)}
        onConfirm={part}
        title={`${own ? "Delete" : "Leave"} ${parting?.name ?? "project"}?`}
        description={
          own
            ? "The project, its models and its sample data are removed for good, also for everyone it is shared with. This cannot be undone."
            : "You can no longer open it, until someone adds you again. The project itself stays as it is."
        }
        confirmLabel={own ? "Delete project" : "Leave project"}
        danger
        loading={remove.loading || leave.loading}
      />
    </section>
  )
}

const ProjectRow = memo(function ProjectRow({
  project: p,
  onDuplicate,
  onPart,
}: {
  project: ProjectSummary
  onDuplicate: (id: string) => void
  onPart: (p: ProjectSummary) => void
}) {
  const own = p.role === "owner"
  return (
    <li className="relative flex items-center gap-4 px-4 py-3 hover:bg-subtle">
      <div className="min-w-0 flex-1">
        {/* The whole row opens the project. The menu sits above this link. */}
        <Link to={`/project/${p.id}`} data-cy="project-link" className="block truncate font-medium after:absolute after:inset-0">
          {p.name}
        </Link>
        <p className="truncate text-fg-muted">
          {!own && <span className="text-fg">Shared by {p.ownerName}. </span>}
          {p.description || `${plural(p.entityCount, "model")}, ${plural(p.relationshipCount, "relationship")}`}
        </p>
      </div>
      {!own && <Badge>{ROLE_LABEL[p.role]}</Badge>}
      <time dateTime={p.updatedAt} title={fullDate(p.updatedAt)} className="shrink-0 text-[13px] text-fg-muted max-sm:hidden">
        {timeAgo(p.updatedAt)}
      </time>
      <span className="relative z-10">
        <Menu
          trigger={
            <IconButton label={`More for ${p.name}`} data-cy="project-menu">
              <Ellipsis />
            </IconButton>
          }
          items={[
            { name: "project-duplicate", label: "Duplicate", icon: <Copy />, onSelect: () => onDuplicate(p.id) },
            own
              ? { name: "project-delete", label: "Delete", icon: <Trash2 />, danger: true, separated: true, onSelect: () => onPart(p) }
              : { name: "project-leave", label: "Leave project", icon: <LogOut />, danger: true, separated: true, onSelect: () => onPart(p) },
          ]}
        />
      </span>
    </li>
  )
})
