import { FileUp, Plus, Spline } from "lucide-react"
import { entityIdsOf, isJunction, isManyToMany } from "../../engine/model"
import type { Issue } from "../../engine/validate"
import { useModelSearch } from "../../hooks/useModelSearch"
import { useCanEdit, useWorkspace } from "../../stores/workspace.store"
import { cn } from "../../utils/cn"
import { SEARCH_FROM } from "../../utils/match"
import { Button, IconButton } from "../shared/Button"
import { Badge } from "../shared/Display"
import { SearchBox } from "../shared/SearchBox"
import { RelationshipRow } from "./RelationshipRow"

interface LeftSidebarProps {
  issues: Issue[]
  onAddModel: () => void
  onConnect: () => void
  onImport: () => void
}

export function LeftSidebar({ issues, onAddModel, onConnect, onImport }: LeftSidebarProps) {
  const { doc, selection, select, search, setSearch } = useWorkspace()
  const canEdit = useCanEdit()
  const { models, ids } = useModelSearch()
  const faulty = new Set(issues.filter((i) => i.severity === "error").flatMap((i) => i.entityIds))
  // The many-to-many summaries first, then the real links they are made of.
  const links = doc.relationships
    .filter((r) => !ids || entityIdsOf(r).some((id) => ids.has(id)))
    .sort((a, b) => Number(isManyToMany(b)) - Number(isManyToMany(a)))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="scroll-slim min-h-0 flex-1 space-y-5 overflow-y-auto p-3">
        <section aria-label="Models">
          <header className="flex h-8 items-center justify-between pl-2">
            <h2 className="text-[13px] font-semibold">Models</h2>
            {canEdit && (
              <IconButton label="Add a model" data-cy="add-model" className="size-7" onClick={onAddModel}>
                <Plus />
              </IconButton>
            )}
          </header>
          {(doc.entities.length >= SEARCH_FROM || search !== "") && (
            <div className="mb-1.5">
              <SearchBox
                label="Find a model"
                data-cy="find-model"
                className="h-8"
                value={search}
                onChange={setSearch}
                onEnter={() => ids && models[0] && select({ kind: "entity", id: models[0].id })}
              />
            </div>
          )}
          {models.map((e) => {
            const active = selection?.kind === "entity" && selection.id === e.id
            return (
              <button
                key={e.id}
                type="button"
                data-cy={`model-${e.name}`}
                aria-pressed={active}
                onClick={() => select({ kind: "entity", id: e.id })}
                className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-hover", active && "bg-hover font-medium")}
              >
                <span className="min-w-0 flex-1 truncate">{e.name || "Unnamed"}</span>
                {faulty.has(e.id) && <span className="size-1.5 rounded-full bg-danger" role="img" aria-label="Has an error" />}
                {isJunction(doc, e.id) && <Badge>junction</Badge>}
                <span className="tabular text-[13px] text-fg-faint" title="Columns">
                  {e.attributes.length}
                </span>
              </button>
            )
          })}
          {doc.entities.length === 0 && (
            <p className="px-2 text-fg-muted">
              {canEdit ? "No models yet. Start with the things you want to keep track of, such as Department." : "No models yet."}
            </p>
          )}
          {doc.entities.length > 0 && models.length === 0 && <p className="px-2 text-fg-muted">No model matches “{search}”.</p>}
        </section>
        {doc.entities.length > 0 && (
          <section aria-label="Relationships">
            <header className="flex h-8 items-center justify-between pl-2">
              <h2 className="text-[13px] font-semibold">Relationships</h2>
              {canEdit && (
                <IconButton label="Connect two models" data-cy="add-relationship" className="size-7" onClick={onConnect}>
                  <Plus />
                </IconButton>
              )}
            </header>
            {links.map((r) => (
              <RelationshipRow
                key={r.id}
                doc={doc}
                relationship={r}
                active={selection?.kind === "relationship" && selection.id === r.id}
                onSelect={(id) => select({ kind: "relationship", id })}
              />
            ))}
            {links.length === 0 && (
              <p className="px-2 text-fg-muted">
                {doc.relationships.length > 0
                  ? "None for these models."
                  : canEdit
                    ? "None yet. Connect two models to see how one points to the other."
                    : "None yet."}
              </p>
            )}
          </section>
        )}
      </div>
      {canEdit && (
        <footer className="grid grid-cols-2 gap-2 border-t p-3">
          <Button size="sm" data-cy="connect-open" icon={<Spline className="size-4" />} disabled={doc.entities.length === 0} onClick={onConnect}>
            Connect
          </Button>
          <Button size="sm" data-cy="import-open" icon={<FileUp className="size-4" />} onClick={onImport}>
            Import
          </Button>
        </footer>
      )}
    </div>
  )
}
