import { CircleCheck, Lightbulb, RotateCcw, Spline, Undo2 } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import type { LessonExercise } from "../../content/lessons/types"
import { entityById, relationshipById } from "../../engine/model"
import { useWorkspaceKeys } from "../../hooks/useWorkspaceKeys"
import { useWorkspace } from "../../stores/workspace.store"
import { DataPlayground } from "../data/DataPlayground"
import { Button, IconButton } from "../shared/Button"
import { Notice } from "../shared/Display"
import { RichText } from "../shared/RichText"
import { DiagramView } from "../workspace/DiagramView"
import { EntityInspector } from "../workspace/EntityInspector"
import { RelationshipDetails } from "../workspace/RelationshipDetails"
import { RelationshipDialog, type RelationshipDraft } from "../workspace/RelationshipDialog"

interface ExerciseProps {
  lessonId: string
  exercise: LessonExercise
  /** Solved on an earlier visit. */
  solvedBefore: boolean
  onSolved: () => void
}

/** The same tools as the real workspace, on a practice model. Mount with a `key` per lesson. */
export function Exercise({ lessonId, exercise, solvedBefore, onSolved }: ExerciseProps) {
  const { doc, practise, close, undo, edit, activeRow, setActiveRow } = useWorkspace()
  const canUndo = useWorkspace((s) => s.past.length > 0)
  const ready = useWorkspace((s) => s.lessonId === lessonId)
  const [hint, setHint] = useState(false)
  const [solved, setSolved] = useState(false)
  const reported = useRef(false)
  useWorkspaceKeys()

  useEffect(() => {
    practise(lessonId, exercise.start())
    return close
  }, [lessonId, exercise, practise, close])

  useEffect(
    () =>
      useWorkspace.subscribe((s) => {
        if (s.lessonId !== lessonId || reported.current || !exercise.done(s.doc)) return
        reported.current = true
        setSolved(true)
        onSolved()
      }),
    [lessonId, exercise, onSolved],
  )

  const restart = () => {
    practise(lessonId, exercise.start())
    reported.current = false
    setSolved(false)
  }
  return (
    <section aria-label="Exercise" className="rounded-xl border bg-surface">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3 p-4 sm:p-5">
        <div className="min-w-0 flex-1 basis-80">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            Your turn
            {(solved || solvedBefore) && <CircleCheck className="size-5 text-ok" aria-label="Solved" />}
          </h2>
          <p className="mt-1 max-w-[62ch] text-[15.5px]">
            <RichText text={exercise.task} />
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" data-cy="exercise-hint" aria-expanded={hint} icon={<Lightbulb className="size-4" />} onClick={() => setHint(!hint)}>
            Hint
          </Button>
          {exercise.mode === "model" && (
            <IconButton label="Undo" hint="Ctrl+Z" data-cy="exercise-undo" disabled={!canUndo} onClick={undo}>
              <Undo2 />
            </IconButton>
          )}
          {exercise.mode === "model" && (
            <Button size="sm" data-cy="exercise-restart" icon={<RotateCcw className="size-4" />} onClick={restart}>
              Start over
            </Button>
          )}
        </div>
        {hint && (
          <Notice className="basis-full" icon={<Lightbulb />}>
            <RichText text={exercise.hint} />
          </Notice>
        )}
        {solved && (
          <Notice tone="ok" className="basis-full animate-pop" icon={<CircleCheck className="text-ok" />}>
            <span role="status" data-cy="exercise-solved">
              <b className="font-semibold">Solved.</b> {exercise.success}
            </span>
          </Notice>
        )}
      </header>
      <div className="overflow-hidden rounded-b-xl border-t">
        {ready &&
          (exercise.mode === "data" ? (
            <DataPlayground doc={doc} onChange={edit} active={activeRow} onActive={setActiveRow} onReset={restart} />
          ) : (
            <ModelBench />
          ))}
      </div>
    </section>
  )
}

function ModelBench() {
  const { doc, selection } = useWorkspace()
  const [draft, setDraft] = useState<RelationshipDraft | null>(null)
  const entity = selection?.kind === "entity" ? entityById(doc, selection.id) : undefined
  const relationship = selection?.kind === "relationship" ? relationshipById(doc, selection.id) : undefined
  const connect = () => setDraft({ fromId: entity?.id ?? null, toId: null })
  return (
    <div className="flex flex-col lg:h-[520px] lg:flex-row">
      <div className="relative h-80 min-w-0 flex-1 lg:h-full">
        <DiagramView embedded issues={[]} onConnect={setDraft} />
        <Button size="sm" className="absolute right-3 top-3 z-10 shadow-card" data-cy="exercise-connect" icon={<Spline className="size-4" />} onClick={connect}>
          Connect
        </Button>
      </div>
      <aside aria-label="Details" className="flex min-h-0 shrink-0 flex-col border-t max-lg:max-h-[480px] lg:w-[360px] lg:border-l lg:border-t-0">
        {entity && <EntityInspector key={entity.id} entity={entity} issues={[]} />}
        {relationship && <RelationshipDetails key={relationship.id} relationship={relationship} issues={[]} />}
        {!entity && !relationship && <p className="m-auto max-w-60 p-6 text-center text-fg-muted">Click a model to edit it, or a line to see its rules.</p>}
      </aside>
      <RelationshipDialog draft={draft} onClose={() => setDraft(null)} />
    </div>
  )
}
