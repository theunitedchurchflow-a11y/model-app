import { Library, Spline } from "lucide-react"
import { useState, type ReactNode } from "react"
import { betterFacts, findingsOf, keyOf, WORST, type Flow, type RepositoryMethod, type Step } from "../../engine/flow"
import { useFlow } from "../../stores/flow.store"
import { useWorkspace } from "../../stores/workspace.store"
import { Button } from "../shared/Button"
import { Notice } from "../shared/Display"
import { SqlBlock } from "../shared/SqlBlock"
import { ConditionTabs } from "./ConditionTabs"
import { ExplainedCode } from "./ExplainedCode"
import { CodeText, FindingCard, Heading, KIND } from "./parts"
import { Layers } from "./RepositoryView"
import { WorkMeter } from "./WorkMeter"

/** Explains what is chosen in the Flow view: a step, a request, or a method of a repository. */
export function FlowDetails() {
  const { map, mode, flowId, step, methodId } = useFlow()
  const flow = map?.flows.find((f) => f.id === flowId)
  const method = map?.repositories.find((m) => m.id === methodId)
  const current = flow?.steps.find((s) => s.id === step)
  let content: ReactNode = <p className="text-fg-muted">Choose something on the left. What it does, and how to make it quicker, is explained here.</p>
  let key = "none"
  if (mode === "repositories" && method) [content, key] = [<MethodDetails method={method} />, method.id]
  else if (mode === "requests" && flow && current) [content, key] = [<StepDetails step={current} />, `${flow.id}-${current.id}`]
  else if (mode === "requests" && flow) [content, key] = [<FlowSummary flow={flow} />, flow.id]
  return (
    // Starts at the top for each new thing.
    <div key={key} className="scroll-slim min-h-0 flex-1 space-y-5 overflow-y-auto p-4 max-lg:pt-12">
      {content}
    </div>
  )
}

const Place = ({ path, line }: { path: string; line: number }) => (
  <p className="break-all text-[13px] text-fg-muted">
    {path}, line {line}
  </p>
)

function InDiagram({ names }: { names: string[] }) {
  const { doc, select, setView, setSearch } = useWorkspace()
  const known = names.flatMap((name) => doc.entities.find((e) => e.name === name) ?? [])
  if (known.length === 0) return null
  return (
    <section className="space-y-2">
      <Heading>Models it uses</Heading>
      <div className="flex flex-wrap gap-1.5">
        {known.map((e) => (
          <Button
            key={e.id}
            size="sm"
            data-cy={`flow-model-${e.name}`}
            title="Show it in the diagram"
            icon={<Spline className="size-3.5" />}
            onClick={() => {
              setSearch("")
              select({ kind: "entity", id: e.id })
              setView("diagram")
            }}
          >
            {e.name}
          </Button>
        ))}
      </div>
    </section>
  )
}

function FlowSummary({ flow }: { flow: Flow }) {
  const setStep = useFlow((s) => s.setStep)
  const findings = [...new Map(findingsOf(flow).map((f) => [keyOf(f), f])).values()].sort((a, b) => WORST[a.level] - WORST[b.level])
  return (
    <>
      <section className="space-y-1.5">
        <h2 className="text-base font-semibold">{flow.title}</h2>
        <p>
          <b className="font-medium">{KIND[flow.kind].label}.</b> {KIND[flow.kind].about}
        </p>
        <p className="text-fg-muted">Press Play to follow it, or click a step to have its code explained.</p>
      </section>
      <section className="space-y-2">
        <Heading>How to make it better</Heading>
        {findings.length === 0 && <Notice tone="ok">Nothing stands out. Every question it asks the database is a quick one, as far as the code shows.</Notice>}
        {findings.map((f) => {
          const at = flow.steps.find((s) => s.findings.includes(f))
          return <FindingCard key={keyOf(f)} finding={f} onGo={at && (() => setStep(at.id))} />
        })}
      </section>
      {flow.fields.length > 0 && (
        <section className="space-y-2">
          <Heading>What the app sends along</Heading>
          <dl className="divide-y rounded-lg border">
            {flow.fields.map((f) => (
              <div key={f.name} className="flex justify-between gap-3 px-3 py-1.5">
                <dt className="min-w-0 break-words">{f.name}</dt>
                <dd className="min-w-0 break-words text-right font-mono text-[12.5px] text-fg-muted">{f.type}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <InDiagram names={flow.entities} />
      {flow.endpoint?.access && (
        <section className="space-y-1">
          <Heading>Who may use it</Heading>
          <p>{flow.endpoint.access === "signed in" ? "Anyone who is signed in." : flow.endpoint.access}</p>
        </section>
      )}
    </>
  )
}

function StepDetails({ step }: { step: Step }) {
  const { openMethod, map } = useFlow()
  const reads = step.queries.filter((q) => q.kind === "read")
  const [chosen, setChosen] = useState(() =>
    Math.max(
      0,
      reads.findIndex((q) => q.findings.length > 0),
    ),
  )
  const query = reads[chosen]
  const own = step.findings.filter((f) => !reads.some((q) => q.findings.includes(f)))
  const id = step.repository && `${step.repository.name}.${step.repository.method}`
  const isListed = map?.repositories.some((m) => m.id === id)
  return (
    <>
      <section className="space-y-1">
        <p className="text-[13px] text-fg-muted">Step {step.id + 1}</p>
        <h2 className="text-base font-semibold">{step.say}</h2>
      </section>
      <section className="space-y-2">
        <Heading>The code, piece by piece</Heading>
        <ExplainedCode code={step.code} />
        <Place path={step.path} line={step.line} />
      </section>
      {query && (
        <>
          <ConditionTabs queries={reads} chosen={chosen} onChange={setChosen} />
          <section className="space-y-2">
            <Heading>What the database is asked, more or less</Heading>
            <SqlBlock sql={query.sql} />
          </section>
          <section className="space-y-2">
            <Heading>How much work that is</Heading>
            <WorkMeter facts={query.facts} better={betterFacts(query.facts, query.findings)} />
          </section>
        </>
      )}
      {(own.length > 0 || (query && query.findings.length > 0)) && (
        <section className="space-y-2">
          <Heading>How to make it better</Heading>
          {[...own, ...(query?.findings ?? [])].map((f) => (
            <FindingCard key={keyOf(f)} finding={f} />
          ))}
        </section>
      )}
      {query && query.findings.length === 0 && own.length === 0 && step.kind === "read" && (
        <Notice tone="ok">This is a good way to ask it. There is nothing to improve here.</Notice>
      )}
      {step.repository && (
        <section className="space-y-2">
          <Heading>{step.kind === "service" ? "What it runs" : "What the repository runs"}</Heading>
          {query && step.kind === "read" && <Layers query={query} />}
          <details>
            <summary className="text-[13px] font-medium text-link hover:underline">Show the code of {step.repository.method}</summary>
            <CodeText className="mt-2 max-h-80 overflow-y-auto">{step.repository.code}</CodeText>
            <Place path={step.repository.path} line={step.repository.line} />
          </details>
          {isListed && id && (
            <Button size="sm" data-cy="flow-open-method" icon={<Library className="size-4" />} onClick={() => openMethod(id)}>
              Open in Repositories
            </Button>
          )}
        </section>
      )}
      <InDiagram names={[...new Set(step.queries.map((q) => q.entity))]} />
    </>
  )
}

function MethodDetails({ method }: { method: RepositoryMethod }) {
  const findings = [...method.findings].sort((a, b) => WORST[a.level] - WORST[b.level])
  return (
    <>
      <section className="space-y-2">
        <h2 className="break-words text-base font-semibold">{method.method}</h2>
        <Heading>How to make it better</Heading>
        {findings.length === 0 && <Notice tone="ok">Nothing stands out. This is a good way to ask it.</Notice>}
        {findings.map((f) => (
          <FindingCard key={keyOf(f)} finding={f} />
        ))}
      </section>
      <section className="space-y-2">
        <Heading>The code, piece by piece</Heading>
        <ExplainedCode code={method.code} />
        <Place path={method.path} line={method.line} />
      </section>
      <InDiagram names={[method.entity]} />
    </>
  )
}
