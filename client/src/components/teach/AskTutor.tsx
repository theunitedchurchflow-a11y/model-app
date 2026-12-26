import { ArrowUp, Square } from "lucide-react"
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react"
import { useAsk } from "../../hooks/useAsk"
import type { AiTopic } from "../../types/ai.types"
import { cn } from "../../utils/cn"
import { AiGate } from "../ai/AiGate"
import { IconButton } from "../shared/Button"
import { Notice } from "../shared/Display"
import { Textarea } from "../shared/Field"
import { Skeleton } from "../shared/States"

const Markdown = lazy(() => import("./Markdown"))

interface AskTutorProps {
  topic: AiTopic
  /** What the engine knows for certain. The tutor explains it and may not contradict it. */
  facts: string
  suggestions: string[]
  className?: string
}

/** Mount with a `key`: a new one starts a new conversation. */
export function AskTutor(props: AskTutorProps) {
  return (
    <AiGate feature="tutor" className={cn("p-4", props.className)}>
      <Conversation {...props} />
    </AiGate>
  )
}

function Conversation({ topic, facts, suggestions, className }: AskTutorProps) {
  const { messages, answer, asking, error, ask, stop } = useAsk(topic, facts)
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState("")
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Not before the first answer: a lesson must open at its top, and the tutor is at the bottom.
    // In braces, because newer browsers return a promise here, which React would take for a clean-up function.
    if (messages.length > 0 || answer) end.current?.scrollIntoView({ block: "nearest" })
  }, [messages, answer])

  const send = async (question: string) => {
    const text = question.trim()
    if (!text || asking) return
    setDraft("")
    setPending(text)
    // A question that failed goes back into the box, so nobody has to type it twice.
    if (!(await ask(text))) setDraft((d) => d || text)
    setPending("")
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void send(draft)
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="scroll-slim min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && !asking && (
          <div className="space-y-2">
            <p className="text-fg-muted">Ask anything about what you are looking at. Answers use your own tables.</p>
            {suggestions.map((s, i) => (
              <button
                key={s}
                type="button"
                data-cy={`ask-suggestion-${i}`}
                onClick={() => void send(s)}
                className="block w-full rounded-lg border px-3 py-2 text-left hover:border-line-strong hover:bg-subtle"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <Suspense fallback={<Skeleton className="h-16" />}>
          {messages.map((m, i) => (m.role === "user" ? <Question key={i} text={m.content} /> : <Markdown key={i} text={m.content} />))}
          {asking && <Question text={pending} />}
          {asking && (answer ? <Markdown text={answer} /> : <p className="animate-pulse text-fg-muted">Thinking…</p>)}
        </Suspense>
        {error && (
          <Notice tone="danger">
            <span role="alert">{error}</span>
          </Notice>
        )}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="flex items-end gap-2 border-t p-3">
        <Textarea
          aria-label="Your question"
          data-cy="ask-input"
          rows={1}
          maxLength={1000}
          placeholder="Ask a question"
          className="field-sizing-content max-h-32 min-h-9 resize-none py-1.5"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey) return
            e.preventDefault()
            void send(draft)
          }}
        />
        {asking ? (
          <IconButton label="Stop" data-cy="ask-stop" className="size-9 border" onClick={stop}>
            <Square />
          </IconButton>
        ) : (
          <IconButton
            type="submit"
            label="Ask"
            data-cy="ask-send"
            disabled={!draft.trim()}
            className="size-9 bg-ink text-on-ink hover:bg-ink-hover hover:text-on-ink"
          >
            <ArrowUp />
          </IconButton>
        )}
      </form>
    </div>
  )
}

const Question = ({ text }: { text: string }) => <p className="ml-8 w-fit justify-self-end rounded-lg bg-subtle px-3 py-2 font-medium">{text}</p>
