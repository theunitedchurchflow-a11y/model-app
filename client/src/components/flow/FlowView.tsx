import { ArrowRight, Eye, ListFilter, PenLine, Route } from "lucide-react"
import { useEffect, type ReactNode } from "react"
import { findingsOf, worstOf, WORST, type CodeMap, type Flow, type RepositoryMethod } from "../../engine/flow"
import { useFlow, type FlowFilter } from "../../stores/flow.store"
import { cn } from "../../utils/cn"
import { Button } from "../shared/Button"
import { Badge, Notice } from "../shared/Display"
import { EmptyState, Skeleton } from "../shared/States"
import { FlowSteps } from "./FlowSteps"
import { KIND, LANE, LEVEL, LevelBadge } from "./parts"
import { RepositoryView } from "./RepositoryView"
import { OpenFolder, SourceBar } from "./SourceBar"

interface FlowViewProps {
  projectId: string
  /** Opens the explanation where it is hidden. */
  onStep: () => void
  /** Opens the list where it is hidden. */
  onList: () => void
  /** Left out for people who may only look. */
  onUpdateModels?: (() => void) | undefined
}

/** How a request travels through the backend, from the code of the project itself. */
export function FlowView({ projectId, onStep, onList, onUpdateModels }: FlowViewProps) {
  const { status, map, mode, flowId, methodId, load, error, showSample } = useFlow()
  useEffect(() => void load(projectId), [projectId, load])

  if (!map)
    return status === "loading" || status === "reading" ? (
      <div className="space-y-3 p-6" role="status" aria-label="Reading the code">
        <p className="text-fg-muted">Reading the code…</p>
        {[1, 2, 3, 4].map((n) => (
          <Skeleton key={n} className="h-12" />
        ))}
      </div>
    ) : (
      <div className="scroll-slim h-full overflow-y-auto">
        <EmptyState
          className="mx-auto max-w-xl py-16"
          icon={<Route />}
          title="See how your backend works"
          action={
            <>
              <OpenFolder />
              <Button data-cy="flow-sample" onClick={() => void showSample()}>
                Look at an example
              </Button>
            </>
          }
        >
          <p>
            Open the folder of your C# backend. Each request becomes a journey that you can follow step by step, with every line explained and advice on what is
            slow.
          </p>
          <p className="mt-2 text-[13px]">The code stays in this browser. It is not uploaded, and not saved with the project.</p>
        </EmptyState>
        {error && (
          <Notice tone="danger" className="mx-auto max-w-xl">
            {error}
          </Notice>
        )}
      </div>
    )

  const flow = mode === "requests" ? map.flows.find((f) => f.id === flowId) : undefined
  const method = mode === "repositories" ? map.repositories.find((m) => m.id === methodId) : undefined
  return (
    <div className="flex h-full flex-col">
      <SourceBar onUpdateModels={onUpdateModels} />
      <div key={flow?.id ?? method?.id ?? mode} className="scroll-slim min-h-0 flex-1 overflow-y-auto">
        {flow ? (
          <>
            <FlowHead flow={flow} />
            <FlowSteps flow={flow} onStep={onStep} />
          </>
        ) : method ? (
          <>
            <Head title={`${method.repository}.${method.method}`} badges={<LevelBadge level={worstOf(method.findings)} />} mono>
              Asks for rows of {method.entity}. Used by {method.usedBy.length === 1 ? "1 request" : `${method.usedBy.length} requests`}.
            </Head>
            <RepositoryView method={method} />
          </>
        ) : (
          <Overview map={map} isRequests={mode === "requests"} onList={onList} />
        )}
      </div>
    </div>
  )
}

const Head = ({ title, badges, mono = false, children }: { title: string; badges: ReactNode; mono?: boolean; children: ReactNode }) => (
  <header className="space-y-1.5 p-4">
    <div className="flex flex-wrap items-center gap-2">
      <h1 className={cn("min-w-0 break-words text-lg font-semibold", mono && "break-all font-mono text-base")}>{title}</h1>
      {badges}
    </div>
    <p className="text-fg-muted">{children}</p>
  </header>
)

const times = (n: number, what: string, more = `${what}s`) => `${n} ${n === 1 ? what : more}`

function FlowHead({ flow }: { flow: Flow }) {
  const asks = flow.steps.filter((s) => s.queries.some((q) => q.kind === "read")).length
  const saves = flow.steps.filter((s) => s.kind === "save").length
  const stops = flow.steps.filter((s) => s.kind === "stop").length
  return (
    <Head
      title={flow.title}
      badges={
        <>
          <Badge>{KIND[flow.kind].label}</Badge>
          {flow.endpoint && (
            <Badge mono className="max-w-full whitespace-normal break-all">
              {flow.endpoint.verb} {flow.endpoint.route}
            </Badge>
          )}
          <LevelBadge level={worstOf(findingsOf(flow))} />
        </>
      }
    >
      {asks === 0 ? "It does not ask the database anything" : `It asks the database in ${times(asks, "step")}`}
      {saves > 0 && ` and saves ${saves === 1 ? "once" : `in ${times(saves, "place")}`}`}.
      {stops > 0 && ` It can stop early in ${times(stops, "place")}, with an error.`}
    </Head>
  )
}

interface Item {
  id: string
  name: string
  about: string
  findings: ReturnType<typeof findingsOf>
}
const flowItem = (f: Flow): Item => ({ id: f.id, name: f.title, about: f.feature, findings: findingsOf(f) })
const methodItem = (m: RepositoryMethod): Item => ({ id: m.id, name: m.method, about: m.repository, findings: m.findings })

/** Shown before anything is chosen: the idea behind it, and where to look first. */
function Overview({ map, isRequests, onList }: { map: CodeMap; isRequests: boolean; onList: () => void }) {
  const { openFlow, openMethod, setFilter } = useFlow()
  const list = (filter: FlowFilter) => {
    setFilter(filter)
    onList()
  }
  const items = isRequests ? map.flows.map(flowItem) : map.repositories.map(methodItem)
  const found = (["slow", "watch", "tip"] as const).map((level) => ({ level, n: items.filter((i) => worstOf(i.findings) === level).length }))
  const first = items
    .flatMap((i) => {
      const [worst] = [...i.findings].sort((a, b) => WORST[a.level] - WORST[b.level])
      return worst && worst.level !== "tip" ? [{ ...i, worst }] : []
    })
    .sort((a, b) => WORST[a.worst.level] - WORST[b.worst.level] || b.findings.length - a.findings.length)
  return (
    <div className="mx-auto max-w-3xl space-y-7 p-4 pb-12 sm:p-6">
      {isRequests ? (
        <section className="space-y-3">
          <h1 className="text-lg font-semibold">How your backend works</h1>
          <p>
            It follows a pattern called CQRS. That only means: requests that <b className="font-medium">change</b> something are kept apart from requests that
            only <b className="font-medium">read</b>. Each request has its own small class, and its own handler that does the work.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["command", "query"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                data-cy={`overview-${kind}`}
                onClick={() => list(kind)}
                className="rounded-lg border bg-surface p-3 text-left hover:border-line-strong hover:bg-subtle"
              >
                <span className="flex items-center gap-2 font-medium [&_svg]:size-4">
                  {kind === "command" ? <PenLine aria-hidden /> : <Eye aria-hidden />}
                  {kind === "command" ? "Commands" : "Queries"}
                  <span className="tabular ml-auto text-fg-muted">{map.flows.filter((f) => f.kind === kind).length}</span>
                </span>
                <span className="mt-1 block text-fg-muted">{KIND[kind].many}</span>
              </button>
            ))}
          </div>
          <ol className="divide-y rounded-lg border bg-surface">
            {Object.entries(LANE).map(([lane, { label, icon, about }]) => (
              <li key={lane} className="flex gap-3 px-3 py-2 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-muted">
                {icon}
                <p>
                  <b className="font-medium">{label}.</b> <span className="text-fg-muted">{about}</span>
                </p>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <section className="space-y-2">
          <h1 className="text-lg font-semibold">What your repositories ask the database</h1>
          <p>
            A repository is the only place that talks to its table. Choose a method to see what it does to the rows, one layer at a time, and what happens when
            the table grows.
          </p>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="font-semibold">Where to look first</h2>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-fg-muted">
          {found.map(({ level, n }) => (
            <span key={level} className="inline-flex items-center gap-1.5">
              <span className={cn("size-1.5 rounded-full", LEVEL[level].dot)} aria-hidden />
              {n} {LEVEL[level].label.toLowerCase()}
            </span>
          ))}
          <span>{items.length - found.reduce((n, f) => n + f.n, 0)} look fine</span>
        </p>
        {first.length === 0 && <Notice tone="ok">Nothing slow stands out in this code.</Notice>}
        <ul className="divide-y rounded-lg border bg-surface">
          {first.slice(0, 8).map((i) => (
            <li key={i.id}>
              <button
                type="button"
                data-cy={`first-${i.id}`}
                onClick={() => (isRequests ? openFlow(i.id) : openMethod(i.id))}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-hover"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{i.name}</span>
                  <span className="block break-words text-[13px] text-fg-muted">
                    {i.about}: {i.worst.title}
                  </span>
                </span>
                <LevelBadge level={i.worst.level} />
                <ArrowRight className="size-4 shrink-0 text-fg-faint" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        {first.length > 8 && (
          <Button size="sm" data-cy="overview-attention" icon={<ListFilter className="size-4" />} onClick={() => list("attention")}>
            List all {first.length} on the left
          </Button>
        )}
      </section>
    </div>
  )
}
