import { FileUp, Plus, Search, Spline } from "lucide-react"
import { useState } from "react"
import { isJunction, isManyToMany } from "../../engine/model"
import type { Issue } from "../../engine/validate"
import { useWorkspace } from "../../stores/workspace.store"
import { cn } from "../../utils/cn"
import { Button, IconButton } from "../shared/Button"
import { Badge } from "../shared/Display"
import { Input } from "../shared/Field"
import { RelationshipRow } from "./RelationshipRow"

const SEARCH_FROM = 8

interface LeftSidebarProps {
  issues: Issue[]
  onAddModel: () => void
  onConnect: () => void
  onImport: () => void
}

export function LeftSidebar({ issues, onAddModel, onConnect, onImport }: LeftSidebarProps) {
  const { doc, selection, select } = useWorkspace()
  const [search, setSearch] = useState("")
  const needle = search.trim().toLowerCase()
  const models = doc.entities.filter((e) => e.name.toLowerCase().includes(needle))
  const faulty = new Set(issues.filter((i) => i.severity === "error").flatMap((i) => i.entityIds))
  // The many-to-many summaries first, then the real links they are made of.
  const links = [...doc.relationships].sort((a, b) => Number(isManyToMany(b)) - Number(isManyToMany(a)))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="scroll-slim min-h-0 flex-1 space-y-5 overflow-y-auto p-3">
        <section aria-label="Models">
          <header className="flex h-8 items-center justify-between pl-2">
            <h2 className="text-[13px] font-semibold">Models</h2>
            <IconButton label="Add a model" data-cy="add-model" className="size-7" onClick={onAddModel}>
              <Plus />
            </IconButton>
          </header>
          {doc.entities.length >= SEARCH_FROM && (
            <div className="relative mb-1.5">
              <Search aria-hidden className="pointer-events-none absolute left-2.5 top-2 size-4 text-fg-faint" />
              <Input
                aria-label="Find a model"
                data-cy="find-model"
                placeholder="Find"
                className="h-8 pl-8"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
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
            <p className="px-2 text-fg-muted">No models yet. Start with the things you want to keep track of, such as Department.</p>
          )}
          {doc.entities.length > 0 && models.length === 0 && <p className="px-2 text-fg-muted">No model matches “{search}”.</p>}
        </section>
        {doc.entities.length > 0 && (
          <section aria-label="Relationships">
            <header className="flex h-8 items-center justify-between pl-2">
              <h2 className="text-[13px] font-semibold">Relationships</h2>
              <IconButton label="Connect two models" data-cy="add-relationship" className="size-7" onClick={onConnect}>
                <Plus />
              </IconButton>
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
            {links.length === 0 && <p className="px-2 text-fg-muted">None yet. Connect two models to see how one points to the other.</p>}
          </section>
        )}
      </div>
      <footer className="grid grid-cols-2 gap-2 border-t p-3">
        <Button size="sm" data-cy="connect-open" icon={<Spline className="size-4" />} disabled={doc.entities.length === 0} onClick={onConnect}>
          Connect
        </Button>
        <Button size="sm" data-cy="import-open" icon={<FileUp className="size-4" />} onClick={onImport}>
          Import
        </Button>
      </footer>
    </div>
  )
}
