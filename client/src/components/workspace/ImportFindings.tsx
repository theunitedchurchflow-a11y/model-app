import { Folder, TriangleAlert, X } from "lucide-react"
import { useState } from "react"
import type { ImportResult } from "../../engine/import"
import { relationshipType, titleOf, TYPE_SHORT } from "../../engine/model"
import type { Entity, ProjectDoc } from "../../engine/types"
import { bestMatch, plain, SEARCH_FROM } from "../../utils/match"
import { Badge, Notice } from "../shared/Display"
import { Switch } from "../shared/Field"
import { SearchBox } from "../shared/SearchBox"

interface ImportFindingsProps {
  base: ProjectDoc
  result: ImportResult
  accepted: Set<string>
  onToggle: (key: string, on: boolean) => void
  /** Given when the models came from files, so that a folder of them can be left out. */
  onRemoveFolder?: (folder: string) => void
  /** Given when there is code to look at: shows where a model is declared. */
  onOpen?: (model: string) => void
  /** Lists every column, for models that nobody has written down yet. */
  detailed?: boolean
}

/** What would be added: the same preview whether it came from code or from a description. */
export function ImportFindings({ base, result, accepted, onToggle, onRemoveFolder, onOpen, detailed = false }: ImportFindingsProps) {
  const [search, setSearch] = useState("")
  const known = new Set([...base.entities.map((e) => e.id), ...base.relationships.map((r) => r.id)])
  const all = result.doc.entities.filter((e) => !known.has(e.id))
  const searchable = all.length + result.updated.length >= SEARCH_FROM
  const needle = searchable ? plain(search) : ""
  /** While searching, only what is about the models with that name is shown. */
  const matches = (text: string) => plain(text).includes(needle)
  const models = all.filter((e) => matches(e.name))
  const best = bestMatch([...models, ...result.updated.filter((u) => matches(u.name))], needle)
  const links = result.doc.relationships.filter((r) => !known.has(r.id) && matches(titleOf(result.doc, r)))
  const questions = result.questions.filter((q) => matches(q.title) || (needle && models.some((m) => q.entityIds.includes(m.id))))
  const ask = (list: typeof questions) => (
    <div className="space-y-2.5">
      {list.map((q) => (
        <Switch key={q.key} label={q.title} hint={q.reason} checked={accepted.has(q.key)} onChange={(on) => onToggle(q.key, on)} data-cy="import-question" />
      ))}
    </div>
  )
  const types = questions.filter((q) => q.kind === "column")
  const removals = questions.filter((q) => q.kind === "removal")
  const fixes = questions.filter((q) => q.kind === "fix")
  const hinted = questions.filter((q) => !["column", "removal", "fix"].includes(q.kind))
  const updated = result.updated.filter((u) => matches(u.name))
  const changed = updated.filter((u) => u.changes.length > 0)
  const same = updated.filter((u) => u.changes.length === 0).map((u) => u.name)
  const folderOf = (e: Entity) => result.doc.folders?.[e.id] ?? ""
  const folders = [...new Set(models.map(folderOf))].sort((a, b) => a.localeCompare(b))
  const warnings = result.warnings.filter(matches).map((w) => (
    <Notice key={w} tone="warn" icon={<TriangleAlert className="text-warn" />}>
      {w}
    </Notice>
  ))
  return (
    <>
      {searchable && (
        <div className="sticky top-0 z-10 bg-surface pb-1">
          <SearchBox
            label="Find a model"
            data-cy="import-search"
            placeholder={onOpen ? "Find a model, then press Enter to see its code" : "Find a model"}
            value={search}
            onChange={setSearch}
            onEnter={() => needle && best && onOpen?.(best.name)}
          />
        </div>
      )}
      {!needle && warnings}
      {removals.length > 0 && (
        <section>
          <h3 className="text-[13px] font-semibold">Remove these? ({removals.length})</h3>
          <p className="mb-2 text-[13px] text-fg-muted">They stay unless you switch them on.</p>
          {ask(removals)}
        </section>
      )}
      {changed.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-[13px] font-semibold">Updates ({changed.length})</h3>
          <ul className="space-y-2.5" data-cy="import-updates">
            {changed.map((u) => (
              <li key={u.id}>
                <p className="font-mono font-medium">{u.name}</p>
                <ul className="list-disc pl-5 text-[13px] text-fg-muted">
                  {u.changes.map((c) => (
                    <li key={c} className="break-words">
                      {c}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}
      {same.length > 0 && (
        <p className="break-words text-[13px] text-fg-muted" data-cy="import-same">
          {same.length > 6
            ? `${same.length} models already have the columns in your code.`
            : `${new Intl.ListFormat("en").format(same)} already ${same.length === 1 ? "has" : "have"} the columns in your code.`}
        </p>
      )}
      {fixes.length > 0 && (
        <section data-cy="import-fixes">
          <h3 className="text-[13px] font-semibold">Fix these errors? ({fixes.length})</h3>
          <p className="mb-2 text-[13px] text-fg-muted">Your code does not solve them. Switch on what you want fixed, then apply.</p>
          {ask(fixes)}
        </section>
      )}
      {needle && models.length + updated.length === 0 && <p className="text-[13px] text-fg-muted">No model matches “{search.trim()}”.</p>}
      <section hidden={models.length === 0 && result.updated.length > 0}>
        <h3 className="mb-1.5 text-[13px] font-semibold">
          {result.updated.length > 0 ? "New models" : "Models"} ({needle ? `${models.length} of ${all.length}` : models.length})
        </h3>
        {detailed ? (
          <ul className="space-y-2.5">
            {models.map((e) => (
              <li key={e.id}>
                <p className="font-mono font-medium">{e.name}</p>
                {e.description && <p className="text-[13px] text-fg-muted">{e.description}</p>}
                <p className="mt-0.5 break-words font-mono text-[12.5px]">
                  {e.attributes.map((a, i) => (
                    <span key={a.id} className={a.isPrimaryKey ? "text-key" : "text-fg-muted"}>
                      {i > 0 && ", "}
                      {a.name}
                    </span>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="space-y-2.5">
            {folders.map((folder) => (
              <div key={folder}>
                {folder && (
                  <p className="mb-1 flex items-center gap-1.5 text-[13px] text-fg-muted">
                    <Folder className="size-3.5 shrink-0" aria-hidden />
                    <span className="min-w-0 break-words">{folder}</span>
                    {onRemoveFolder && (
                      <button
                        type="button"
                        aria-label={`Leave out ${folder}`}
                        title="Leave this folder out"
                        data-cy={`import-leave-out-${folder}`}
                        className="grid size-6 shrink-0 place-items-center rounded text-fg-faint hover:bg-hover hover:text-fg"
                        onClick={() => onRemoveFolder(folder)}
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </p>
                )}
                <ul className="flex flex-wrap gap-1.5">
                  {models
                    .filter((e) => folderOf(e) === folder)
                    .map((e) => (
                      <li key={e.id}>
                        <ModelName entity={e} onOpen={onOpen} />
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
      {links.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-[13px] font-semibold">Relationships ({links.length})</h3>
          <ul className="space-y-1">
            {links.map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <Badge tone="rel" mono className="w-9 justify-center">
                  {TYPE_SHORT[relationshipType(r)]}
                </Badge>
                {titleOf(result.doc, r)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {types.length > 0 && (
        <section>
          <h3 className="text-[13px] font-semibold">Are these enums? ({types.length})</h3>
          <p className="mb-2 text-[13px] text-fg-muted">These types are not in your code. Their columns are left out unless you switch them on.</p>
          {ask(types)}
        </section>
      )}
      {hinted.length > 0 && (
        <section>
          <h3 className="text-[13px] font-semibold">Are these relationships? ({hinted.length})</h3>
          <p className="mb-2 text-[13px] text-fg-muted">They are only hinted at, so they are left out unless you switch them on.</p>
          {ask(hinted)}
        </section>
      )}
      {/* The models come first while someone is looking for one. */}
      {needle && warnings}
    </>
  )
}

function ModelName({ entity, onOpen }: { entity: Entity; onOpen?: ((model: string) => void) | undefined }) {
  const name = (
    <Badge mono className="text-fg">
      {entity.name} <span className="font-normal text-fg-muted">{entity.attributes.length}</span>
    </Badge>
  )
  if (!onOpen) return name
  return (
    <button
      type="button"
      title={`Show ${entity.name} in the code`}
      data-cy={`import-model-${entity.name}`}
      className="rounded-md hover:bg-hover hover:ring-1 hover:ring-line-strong"
      onClick={() => onOpen(entity.name)}
    >
      {name}
    </button>
  )
}
