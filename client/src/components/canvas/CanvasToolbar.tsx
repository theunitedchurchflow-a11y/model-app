import { Panel, useReactFlow, useStore } from "@xyflow/react"
import { ChevronsDownUp, ChevronsUpDown, Maximize, Minus, Plus, Workflow } from "lucide-react"
import { IconButton } from "../shared/Button"
import { FIT } from "./geometry"

interface CanvasToolbarProps {
  onArrange?: () => void
  onToggleAll?: () => void
  allCollapsed?: boolean
}

export function CanvasToolbar({ onArrange, onToggleAll, allCollapsed = false }: CanvasToolbarProps) {
  const flow = useReactFlow()
  const zoom = useStore((s) => Math.round(s.transform[2] * 100))
  const fit = () => void flow.fitView({ ...FIT, duration: 250 })
  return (
    <Panel position="bottom-left" className="!m-3">
      <div role="toolbar" aria-label="Diagram" className="flex items-center gap-0.5 rounded-lg border bg-surface p-1 shadow-card">
        <IconButton label="Zoom out" data-cy="zoom-out" onClick={() => void flow.zoomOut({ duration: 150 })}>
          <Minus />
        </IconButton>
        <span className="tabular w-11 text-center text-[13px] text-fg-muted">{zoom}%</span>
        <IconButton label="Zoom in" data-cy="zoom-in" onClick={() => void flow.zoomIn({ duration: 150 })}>
          <Plus />
        </IconButton>
        <IconButton label="Fit everything" data-cy="zoom-fit" onClick={fit}>
          <Maximize />
        </IconButton>
        {onArrange && (
          <IconButton
            label="Arrange automatically"
            data-cy="auto-layout"
            onClick={() => {
              onArrange()
              setTimeout(fit, 60)
            }}
          >
            <Workflow />
          </IconButton>
        )}
        {onToggleAll && (
          <IconButton label={allCollapsed ? "Show all columns" : "Show only keys"} data-cy="toggle-columns" onClick={onToggleAll}>
            {allCollapsed ? <ChevronsUpDown /> : <ChevronsDownUp />}
          </IconButton>
        )}
      </div>
    </Panel>
  )
}
