import { ClipboardList, Download, Sparkles } from "lucide-react"
import { useMemo, useState } from "react"
import { byArea, MAX_STORY_FACTS, storiesMarkdown, storyFacts, storySentence } from "../../engine/stories"
import { useUserStories } from "../../hooks/useAi"
import { useWorkspace } from "../../stores/workspace.store"
import type { UserStoriesInput, UserStory } from "../../types/ai.types"
import { cn } from "../../utils/cn"
import { tokens } from "../../utils/numbers"
import { fileName, saveFile } from "../../utils/saveFile"
import { AiGate } from "../ai/AiGate"
import { Button } from "../shared/Button"
import { Badge, Notice } from "../shared/Display"
import { Field, Textarea } from "../shared/Field"
import { Tabs } from "../shared/Navigation"
import { CopyButton } from "../shared/SqlBlock"
import { EmptyState, Skeleton } from "../shared/States"

interface StoriesViewProps {
  /** The model that is open. The stories are about it, unless the person asks for more. */
  chosen: string | null
  /** The models that were searched for. */
  among: ReadonlySet<string> | null
  className?: string
}

/** From this many models on, the stories of the whole app stay general, so the page says how to get more. */
const LARGE_PROJECT = 40

/** What people want to do with the app, written by AI from the models. */
export function StoriesView({ chosen, among, className }: StoriesViewProps) {
  const hasModels = useWorkspace((s) => s.doc.entities.length > 0)
  return (
    <div className={cn("scroll-slim overflow-y-auto", className)}>
      {hasModels ? (
        <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
          <header>
            <h2 className="text-base font-semibold">User stories</h2>
            <p className="text-fg-muted">
              An AI reads your models and writes what people would want to do with the app, as a first backlog. It can be wrong, and it changes nothing.
            </p>
          </header>
          <AiGate feature="user_stories">
            <Stories chosen={chosen} among={among} />
          </AiGate>
        </div>
      ) : (
        <EmptyState className="h-full justify-center" icon={<ClipboardList />} title="No models to write about yet">
          Add models, and this page turns them into user stories.
        </EmptyState>
      )}
    </div>
  )
}

const count = (n: number) => `${n} ${n === 1 ? "model" : "models"}`
const subject = ({ focused, tables }: Pick<UserStoriesInput, "focused" | "tables">) =>
  !focused ? "the whole project" : tables.length === 1 ? tables[0] : `${count(tables.length)} you searched for`

function Stories({ chosen, among }: Pick<StoriesViewProps, "chosen" | "among">) {
  const { projectId, name, description, doc, select, setView } = useWorkspace()
  const { saved, ask } = useUserStories(projectId)
  const [about, setAbout] = useState(saved?.input.about ?? "")
  // Kept with the model it was switched for, so that opening another model is about that one again.
  const [widened, setWidened] = useState<string | null>(null)
  const open = doc.entities.find((e) => e.id === chosen)
  const only = open && widened !== open.id ? open.id : null
  const scope = useMemo(() => (only ? new Set([only]) : among), [only, among])
  const facts = useMemo(() => storyFacts(doc, scope), [doc, scope])
  const tooLarge = facts.length > MAX_STORY_FACTS
  const models = scope ? doc.entities.filter((e) => scope.has(e.id)) : doc.entities
  const input = { facts, tables: models.map((e) => e.name), focused: scope !== null }
  const send = () => ask.run({ name, notes: description, about: about.trim(), ...input })
  const show = (table: string) => {
    const entity = doc.entities.find((e) => e.name === table)
    if (!entity) return
    select({ kind: "entity", id: entity.id })
    setView("diagram")
  }
  const result = saved?.result
  const markdown = result ? storiesMarkdown(name, result.stories) : ""
  return (
    <div className="space-y-4" aria-live="polite">
      {open && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="font-medium">Write stories for</span>
          <Tabs
            look="segment"
            label="Write stories for"
            name="stories-scope"
            items={[
              { value: "one", label: open.name },
              { value: "more", label: among ? `${count(among.size)} you searched for` : `All ${count(doc.entities.length)}` },
            ]}
            value={only ? "one" : "more"}
            onChange={(v) => setWidened(v === "more" ? open.id : null)}
          />
        </div>
      )}
      <Field
        label="Who uses the app, and what for?"
        hint="Optional, but it makes the stories much better. Leave out real people’s details: this is sent to the AI provider."
      >
        {(p) => (
          <Textarea
            {...p}
            data-cy="stories-about"
            maxLength={1000}
            className="resize-none"
            placeholder="Project managers plan budgets. Finance approves them, and engineers log their hours."
            value={about}
            onChange={(e) => setAbout(e.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button data-cy="stories-write" icon={<Sparkles className="size-4" />} loading={ask.loading} disabled={tooLarge} onClick={send}>
          {result ? "Write again" : "Write user stories"}
        </Button>
        <span className="text-fg-muted">
          {ask.loading
            ? "Reading your models. This can take a minute."
            : tooLarge
              ? "These are too many models to read at once. Open one model, or search for one part of the app."
              : scope
                ? `Only about ${subject(input)}.`
                : models.length >= LARGE_PROJECT
                  ? `Covers all ${models.length} models in up to 25 stories. For more detail, open one model, or search for one part of the app.`
                  : ""}
        </span>
      </div>
      {ask.error && (
        <Notice tone="danger">
          <span role="alert">{ask.error}</span>
        </Notice>
      )}
      {ask.loading && <Skeleton className="h-24" />}
      {result && !ask.loading && (
        <>
          {subject(saved.input) !== subject(input) ? (
            <Notice>These stories are about {subject(saved.input)}. Writing again replaces them.</Notice>
          ) : (
            saved.input.facts !== facts && <Notice tone="warn">The models have changed since these stories were written.</Notice>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
            <p className="text-fg-muted">
              {result.stories.length} {result.stories.length === 1 ? "story" : "stories"}. They are not saved in the project, so download what you want to keep.
            </p>
            <span className="flex items-center gap-1">
              <CopyButton text={markdown} label="Copy all as Markdown" />
              <Button
                size="sm"
                data-cy="stories-download"
                icon={<Download className="size-4" />}
                onClick={() => saveFile(markdown, `${fileName(name)}-user-stories.md`, "text/markdown;charset=utf-8")}
              >
                Download
              </Button>
            </span>
          </div>
          {byArea(result.stories).map(({ area, stories }) => (
            <section key={area} className="space-y-2.5">
              <h3 className="font-semibold">
                {area} <span className="tabular font-normal text-fg-muted">({stories.length})</span>
              </h3>
              {stories.map((s, i) => (
                <StoryCard key={`${i}-${s.title}`} story={s} known={(t) => doc.entities.some((e) => e.name === t)} onShow={show} />
              ))}
            </section>
          ))}
          {result.questions.length > 0 && (
            <div>
              <h3 className="font-semibold">Answers that would improve these</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-fg-muted">
                {result.questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[13px] text-fg-faint">
            Written by {result.model}
            {result.creditsCharged > 0 && `, ${tokens(result.creditsCharged)}`}
          </p>
        </>
      )}
    </div>
  )
}

function StoryCard({ story: s, known, onShow }: { story: UserStory; known: (table: string) => boolean; onShow: (table: string) => void }) {
  return (
    <article data-cy="story" className="rounded-lg border bg-surface p-3.5">
      <h4 className="flex flex-wrap items-center gap-1.5 font-semibold">
        {s.title}
        {s.basis === "assumed" && <Badge tone="warn">Assumed</Badge>}
      </h4>
      <p className="mt-1">{storySentence(s)}</p>
      {s.acceptance.length > 0 && (
        <ul aria-label="Done when" className="mt-2 list-disc space-y-0.5 pl-5 text-fg-muted">
          {s.acceptance.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
      {s.tables.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {s.tables.map((t) =>
            known(t) ? (
              <button key={t} type="button" data-cy="story-model" title="Show in diagram" className="rounded hover:opacity-80" onClick={() => onShow(t)}>
                <Badge mono>{t}</Badge>
              </button>
            ) : (
              <Badge key={t} mono>
                {t}
              </Badge>
            ),
          )}
        </p>
      )}
    </article>
  )
}
