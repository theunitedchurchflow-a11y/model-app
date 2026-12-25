import { ReactFlowProvider } from "@xyflow/react"
import { useMemo, useState } from "react"
import type { RowRef } from "../../engine/linking"
import { relationshipById, titleOf } from "../../engine/model"
import { summarise } from "../../engine/teach/steps"
import type { ProjectDoc } from "../../engine/types"
import { CanvasToolbar } from "../canvas/CanvasToolbar"
import { ErCanvas, type CanvasSelection } from "../canvas/ErCanvas"
import { withPositions } from "../canvas/layout"
import { DataPlayground } from "../data/DataPlayground"
import { QueryView } from "../query/QueryView"
import { TeachPanel } from "../teach/TeachPanel"

/** The live pictures inside a lesson. Each has its own copy of the model, so nothing done here can go wrong. */
export function DiagramDemo({ model, height = 320 }: { model: () => ProjectDoc; height?: number }) {
  const [doc, setDoc] = useState(() => withPositions(model()))
  const [selection, setSelection] = useState<CanvasSelection | null>(null)
  const chosen = selection?.kind === "relationship" ? relationshipById(doc, selection.id) : undefined
  return (
    <div className="overflow-hidden rounded-lg border">
      <div style={{ height }}>
        <ReactFlowProvider>
          <ErCanvas
            embedded
            doc={doc}
            selection={selection}
            onSelect={setSelection}
            onMove={(positions) => setDoc((d) => ({ ...d, positions: { ...d.positions, ...positions } }))}
          >
            <CanvasToolbar />
          </ErCanvas>
        </ReactFlowProvider>
      </div>
      {chosen && (
        <p aria-live="polite" className="border-t bg-surface px-4 py-2.5">
          <b className="font-semibold">{titleOf(doc, chosen)}.</b> {summarise(doc, chosen.id)}
        </p>
      )}
    </div>
  )
}

export function DataDemo({ model }: { model: () => ProjectDoc }) {
  const [doc, setDoc] = useState(model)
  const [active, setActive] = useState<RowRef | null>(null)
  return (
    <DataPlayground
      className="overflow-hidden rounded-lg border"
      doc={doc}
      onChange={setDoc}
      active={active}
      onActive={setActive}
      onReset={() => setDoc(model())}
    />
  )
}

export function QueryDemo({ model }: { model: () => ProjectDoc }) {
  const doc = useMemo(() => model(), [model])
  return <QueryView className="overflow-hidden rounded-lg border bg-canvas" doc={doc} relationshipId={null} onRelationship={() => undefined} fixed />
}

export function StepsDemo({ model }: { model: () => ProjectDoc }) {
  const doc = useMemo(() => model(), [model])
  return (
    <div className="flex h-[440px] flex-col rounded-lg border bg-surface">
      <TeachPanel doc={doc} relationshipId={doc.relationships[0].id} />
    </div>
  )
}
