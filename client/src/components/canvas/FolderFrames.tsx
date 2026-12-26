import { useReactFlow, useStore, ViewportPortal } from "@xyflow/react"
import { useMemo } from "react"
import type { ProjectDoc } from "../../engine/types"
import { FRAME } from "./geometry"
import { folderFrames } from "./layout"

/** The folders of the models, drawn behind them. A click on a name goes to that folder. */
export function FolderFrames({ doc }: { doc: ProjectDoc }) {
  const { fitBounds } = useReactFlow()
  const frames = useMemo(() => folderFrames(doc), [doc])
  // The name keeps its size on the screen while zooming out, up to the height that is kept free for it.
  const size = useStore((s) => Math.round(Math.min(FRAME.top - 34, Math.max(18, 13 / s.transform[2]))))
  if (frames.length === 0) return null
  return (
    <ViewportPortal>
      {frames.map((f) => (
        <div
          key={f.folder}
          className="absolute rounded-2xl border border-line-strong bg-subtle/40"
          style={{ transform: `translate(${f.x}px, ${f.y}px)`, width: f.width, height: f.height, zIndex: -1 }}
        >
          <button
            type="button"
            data-cy={`frame-${f.folder}`}
            title={`Go to ${f.folder}`}
            className="nodrag nopan pointer-events-auto block max-w-full truncate rounded-lg px-6 pt-3 text-left font-semibold leading-snug text-fg-muted hover:text-fg"
            style={{ fontSize: size }}
            onClick={() => void fitBounds(f, { padding: 0.08, duration: 300 })}
          >
            {f.folder.split("/").slice(-2).join(" / ")}
          </button>
        </div>
      ))}
    </ViewportPortal>
  )
}
