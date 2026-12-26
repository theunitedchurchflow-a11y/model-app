import { useMemo } from "react"
import { findingsOf, worstOf, WORST, type Flow, type RepositoryMethod } from "../../engine/flow"
import { useFlow, type FlowFilter } from "../../stores/flow.store"
import { useWorkspace } from "../../stores/workspace.store"
import { cn } from "../../utils/cn"
import { plain } from "../../utils/match"
import { Select } from "../shared/Field"
import { Tabs } from "../shared/Navigation"
import { SearchBox } from "../shared/SearchBox"
import { LevelDot } from "./parts"

const MODES = [
  { value: "requests", label: "Requests" },
  { value: "repositories", label: "Repositories" },
] as const

const rank = (level: ReturnType<typeof worstOf>) => (level ? WORST[level] : 3)
const needsAttention = (level: ReturnType<typeof worstOf>) => level === "slow" || level === "watch"
const matches = (needle: string, ...texts: (string | undefined)[]) => !needle || texts.some((t) => t && plain(t).includes(needle))

interface Row {
  id: string
  group: string
  name: string
  about: string
  level: ReturnType<typeof worstOf>
}

const flowRow = (f: Flow): Row => ({ id: f.id, group: f.feature, name: f.title, about: f.endpoint?.verb ?? "", level: worstOf(findingsOf(f)) })
const methodRow = (m: RepositoryMethod): Row => ({
  id: m.id,
  group: m.repository,
  name: m.method,
  about: m.usedBy.length > 0 ? `${m.usedBy.length}×` : "",
  level: worstOf(m.findings),
})

/** `onOpen` runs after something was chosen, so that a narrow screen can make room for it. */
export function FlowList({ onOpen }: { onOpen: () => void }) {
  const { map, mode, setMode, filter, setFilter, flowId, methodId, openFlow, openMethod } = useFlow()
  const { search, setSearch } = useWorkspace()
  const needle = plain(search)
  const isRequests = mode === "requests"

  const groups = useMemo(() => {
    const rows = isRequests
      ? (map?.flows ?? [])
          .filter((f) => (filter === "command" || filter === "query" ? f.kind === filter : true))
          .filter((f) => matches(needle, f.title, f.request, f.feature, f.endpoint?.route, ...f.entities))
          .map(flowRow)
      : (map?.repositories ?? []).filter((m) => matches(needle, m.repository, m.method, m.entity)).map(methodRow)
    const kept = rows.filter((r) => filter !== "attention" || needsAttention(r.level))
    // With this filter the worst come first, whatever they belong to.
    if (filter === "attention") return kept.length > 0 ? [["Most important first", kept.sort((a, b) => rank(a.level) - rank(b.level))] as const] : []
    const byGroup = new Map<string, Row[]>()
    for (const r of kept) byGroup.set(r.group, [...(byGroup.get(r.group) ?? []), r])
    return [...byGroup]
  }, [map, isRequests, filter, needle])

  if (!map) return <p className="p-4 text-fg-muted">Your requests appear here once your code is open.</p>
  const total = groups.reduce((n, [, rows]) => n + rows.length, 0)
  const chosen = isRequests ? flowId : methodId
  const open = (id: string) => {
    if (isRequests) openFlow(id)
    else openMethod(id)
    onOpen()
  }
  // The filter for commands and queries means nothing for a repository.
  const shownFilter = isRequests || filter === "attention" ? filter : "all"
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b p-3">
        <Tabs
          look="segment"
          label="What to look at"
          name="flow-mode"
          items={MODES}
          value={mode}
          onChange={setMode}
          className="[&>button]:flex-1 [&>button]:justify-center"
        />
        <SearchBox
          label={isRequests ? "Find a request" : "Find a repository"}
          data-cy="flow-search"
          className="h-8"
          value={search}
          onChange={setSearch}
          onEnter={() => groups[0] && open(groups[0][1][0].id)}
        />
        <Select aria-label="Show" data-cy="flow-filter" className="h-8" value={shownFilter} onChange={(e) => setFilter(e.target.value as FlowFilter)}>
          <option value="all">Everything</option>
          {isRequests && <option value="command">Commands: change data</option>}
          {isRequests && <option value="query">Queries: only read</option>}
          <option value="attention">Slow or worth a look</option>
        </Select>
      </div>
      <nav aria-label={isRequests ? "Requests" : "Repositories"} className="scroll-slim min-h-0 flex-1 overflow-y-auto p-2">
        <p className="px-2 pb-1 text-[13px] text-fg-muted" role="status">
          {total === 0
            ? "Nothing matches."
            : `${total.toLocaleString("en")} ${isRequests ? (total === 1 ? "request" : "requests") : total === 1 ? "method" : "methods"}`}
        </p>
        {groups.map(([group, rows]) => (
          // Closed when there are many. Searching opens them all.
          <details
            key={`${mode}-${group}-${needle !== ""}`}
            open={needle !== "" || groups.length === 1 || rows.some((r) => r.id === chosen)}
            className="group/feature"
          >
            <summary className="flex list-none items-center gap-2 rounded-md px-2 py-1 font-medium hover:bg-hover [&::-webkit-details-marker]:hidden">
              <span aria-hidden className="text-fg-faint transition-transform group-open/feature:rotate-90">
                ›
              </span>
              <span className="min-w-0 flex-1 truncate" title={group}>
                {group}
              </span>
              <LevelDot level={worstOf(rows.flatMap((r) => (r.level ? [{ level: r.level }] : [])))} />
              <span className="tabular text-[13px] font-normal text-fg-faint">{rows.length}</span>
            </summary>
            <ul className="mb-1 ml-3 border-l pl-1.5">
              {rows.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    data-cy={`flow-item-${r.id}`}
                    aria-current={chosen === r.id}
                    title={r.name}
                    onClick={() => open(r.id)}
                    className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-hover", chosen === r.id && "bg-hover font-medium")}
                  >
                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                    <LevelDot level={r.level} />
                    <span className="shrink-0 font-mono text-[11px] text-fg-faint">{r.about}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </nav>
    </div>
  )
}
