import { useCallback, useEffect, useMemo, useState } from "react"
import { Link, useParams } from "react-router-dom"
import { CodeView } from "../../components/code/CodeView"
import { DataPlayground } from "../../components/data/DataPlayground"
import { FlowDetails } from "../../components/flow/FlowDetails"
import { FlowList } from "../../components/flow/FlowList"
import { FlowView } from "../../components/flow/FlowView"
import { QueryView } from "../../components/query/QueryView"
import { buttonClass } from "../../components/shared/Button"
import { Notice } from "../../components/shared/Display"
import { ErrorState, Skeleton, SlowNotice } from "../../components/shared/States"
import { AddModelDialog } from "../../components/workspace/AddModelDialog"
import { DiagramView } from "../../components/workspace/DiagramView"
import { ImportDialog } from "../../components/workspace/ImportDialog"
import { IssuesView } from "../../components/workspace/IssuesView"
import { LeftSidebar } from "../../components/workspace/LeftSidebar"
import { Panel } from "../../components/workspace/Panel"
import { RelationshipDialog, type RelationshipDraft } from "../../components/workspace/RelationshipDialog"
import { RightPanel } from "../../components/workspace/RightPanel"
import { StoriesView } from "../../components/workspace/StoriesView"
import { TopBar } from "../../components/workspace/TopBar"
import { useToast } from "../../contexts/ToastContext"
import { physicalIds } from "../../engine/linking"
import { entityIdsOf, relationshipById } from "../../engine/model"
import { isCurrent, useAutosave } from "../../hooks/useAutosave"
import { useIssues } from "../../hooks/useIssues"
import { useLiveProject } from "../../hooks/useLiveProject"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import { useModelSearch } from "../../hooks/useModelSearch"
import { useProject } from "../../hooks/useProjects"
import { useWorkspaceKeys } from "../../hooks/useWorkspaceKeys"
import { useFlow } from "../../stores/flow.store"
import { useCanEdit, useWorkspace } from "../../stores/workspace.store"

export default function WorkspacePage() {
  const { id = "" } = useParams()
  const query = useProject(id)
  const openId = useWorkspace((s) => s.projectId)
  const { open, close } = useWorkspace.getState()
  const { refresh } = query
  const flush = useAutosave()

  useEffect(() => {
    // A cached copy may be out of date, so the editor waits for the fresh one.
    if (!query.data || query.fetching || openId === id) return
    if (isCurrent(query.data)) open(query.data)
    else refresh()
  }, [query.data, query.fetching, openId, id, open, refresh])
  useEffect(
    () => () => {
      flush()
      close()
    },
    [id, flush, close],
  )

  if (query.error && openId !== id) return <ErrorState className="h-full justify-center" message={query.error} onRetry={refresh} />
  if (openId !== id) return <WorkspaceSkeleton />
  return <Workspace id={id} />
}

function Workspace({ id }: { id: string }) {
  const { doc, name, view, selection, select, edit, activeRow, setActiveRow, saveState, search, setSearch } = useWorkspace()
  const canEdit = useCanEdit()
  const { models, ids } = useModelSearch()
  // When nothing matches, the views keep showing everything instead of nothing.
  const found = ids?.size ? ids : null
  const { notify } = useToast()
  const wide = useMediaQuery("(min-width: 1024px)")
  const [left, setLeft] = useState(wide)
  const [right, setRight] = useState(wide)
  const [dialog, setDialog] = useState<"model" | "import" | "update" | null>(null)
  const [draft, setDraft] = useState<RelationshipDraft | null>(null)
  const issues = useIssues(doc)
  const code = useFlow((s) => (s.projectId === id ? s.folder : null))
  const isFlow = view === "flow"
  useWorkspaceKeys()
  useLiveProject(id)

  const relationshipId = selection?.kind === "relationship" ? selection.id : null
  const followed = useMemo(() => (relationshipId ? new Set(physicalIds(doc, relationshipId)) : undefined), [doc, relationshipId])
  const involved = useMemo(() => {
    const r = relationshipId ? relationshipById(doc, relationshipId) : undefined
    return r ? entityIdsOf(r) : found ? [...found] : undefined
  }, [doc, relationshipId, found])
  const chosenModel = selection?.kind === "entity" ? selection.id : null
  const chooseRelationship = useCallback((id: string | null) => select(id ? { kind: "relationship", id } : null), [select])
  // On a small screen the panels cover the diagram, so choosing something swaps one for the other.
  const [shown, setShown] = useState(selection)
  if (selection !== shown) {
    setShown(selection)
    if (!wide && selection) {
      setLeft(false)
      setRight(true)
    }
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TopBar
        issues={issues}
        left={left}
        right={right}
        onLeft={() => {
          setLeft(!left)
          if (!wide) setRight(false)
        }}
        onRight={() => {
          setRight(!right)
          if (!wide) setLeft(false)
        }}
      />
      {saveState === "gone" && (
        <Notice tone="danger" className="rounded-none">
          <span className="flex flex-wrap items-center gap-3">
            This project was deleted, or you no longer have access to it. Nothing here is saved any more. Export still works, if you want to keep a copy.
            <Link to="/" data-cy="leave-gone" className={buttonClass("secondary", "sm")}>
              Back to projects
            </Link>
          </span>
        </Notice>
      )}
      <div className="relative flex min-h-0 flex-1">
        <Panel side="left" open={left} label={isFlow ? "List" : "Models"} onClose={() => setLeft(false)}>
          {isFlow ? (
            <FlowList onOpen={() => !wide && setLeft(false)} />
          ) : (
            <LeftSidebar
              issues={issues}
              onAddModel={() => setDialog("model")}
              onConnect={() => setDraft({ fromId: selection?.kind === "entity" ? selection.id : null, toId: null })}
              onImport={() => setDialog("import")}
            />
          )}
        </Panel>
        <main className="flex min-w-0 flex-1 flex-col">
          {ids && !isFlow && (
            <p role="status" className="flex flex-wrap items-center gap-x-2 border-b bg-surface px-4 py-1.5 text-[13px] text-fg-muted">
              {found
                ? `${found.size} of ${doc.entities.length} models match “${search.trim()}”.`
                : `No model matches “${search.trim()}”, so everything is shown.`}
              <button type="button" data-cy="search-clear" className="font-medium text-link hover:underline" onClick={() => setSearch("")}>
                Clear search
              </button>
            </p>
          )}
          <div className="relative min-h-0 flex-1">
            {view === "diagram" && (
              <DiagramView found={found} issues={issues} onConnect={setDraft} onAddModel={() => setDialog("model")} onImport={() => setDialog("import")} />
            )}
            {view === "data" && (
              <DataPlayground
                className="h-full"
                doc={doc}
                onChange={edit}
                readOnly={!canEdit}
                active={activeRow}
                onActive={setActiveRow}
                relationshipIds={followed}
                entityIds={involved}
                focusId={chosenModel}
                toolbar={
                  followed && (
                    <span className="flex items-center gap-1.5 text-[13px] text-fg-muted">
                      Only the tables of this relationship
                      <button type="button" data-cy="follow-all" className="font-medium text-link hover:underline" onClick={() => select(null)}>
                        Show all
                      </button>
                    </span>
                  )
                }
              />
            )}
            {view === "query" && <QueryView className="h-full" among={found} doc={doc} relationshipId={relationshipId} onRelationship={chooseRelationship} />}
            {isFlow && (
              <FlowView
                projectId={id}
                onList={() => {
                  setLeft(true)
                  if (!wide) setRight(false)
                }}
                onStep={() => {
                  setRight(true)
                  if (!wide) setLeft(false)
                }}
                onUpdateModels={canEdit ? () => setDialog("update") : undefined}
              />
            )}
            {view === "code" && (
              <CodeView
                className="h-full"
                found={found}
                focusId={chosenModel ?? (found ? models[0].id : null)}
                doc={doc}
                {...(canEdit ? { onChange: edit } : {})}
                projectName={name}
                relationshipId={relationshipId}
                onRelationship={chooseRelationship}
              />
            )}
            {view === "stories" && <StoriesView className="h-full" chosen={chosenModel} among={found} />}
            {view === "issues" && <IssuesView className="h-full" among={found} issues={issues} hasModels={doc.entities.length > 0} />}
          </div>
        </main>
        <Panel side="right" open={right} label="Details" onClose={() => setRight(false)}>
          {isFlow ? <FlowDetails /> : <RightPanel issues={issues} onPaste={() => setDialog("import")} />}
        </Panel>
      </div>
      <AddModelDialog open={dialog === "model"} onClose={() => setDialog(null)} />
      <ImportDialog
        open={dialog === "import" || dialog === "update"}
        files={dialog === "update" ? code?.files : undefined}
        onClose={() => setDialog(null)}
        base={doc}
        submitLabel="Add to project"
        onImport={(next) => {
          edit(() => next)
          setDialog(null)
          const added = next.entities.length - doc.entities.length
          notify(added > 0 ? `${added} ${added === 1 ? "model" : "models"} added` : "Project updated", "success")
        }}
      />
      <RelationshipDialog draft={draft} onClose={() => setDraft(null)} />
    </div>
  )
}

const WorkspaceSkeleton = () => (
  <div className="flex h-dvh flex-col" aria-label="Loading the project">
    <div className="flex h-12 items-center gap-3 border-b bg-surface px-3">
      <Skeleton className="size-7" />
      <Skeleton className="h-5 w-40" />
      <Skeleton className="mx-auto h-7 w-80 max-md:hidden" />
    </div>
    <div className="flex flex-1">
      <div className="w-64 space-y-3 border-r bg-surface p-4 max-lg:hidden">
        {[1, 2, 3, 4, 5].map((n) => (
          <Skeleton key={n} className="h-5" />
        ))}
      </div>
      <div className="grid flex-1 place-content-center gap-6">
        <div className="flex gap-24">
          <Skeleton className="h-40 w-56" />
          <Skeleton className="mt-16 h-48 w-56 max-sm:hidden" />
        </div>
        <SlowNotice />
      </div>
    </div>
  </div>
)
