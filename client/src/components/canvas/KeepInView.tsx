import { useReactFlow, useStoreApi } from "@xyflow/react"
import { useEffect, useRef } from "react"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import { FIT } from "./geometry"

/** Shows everything after a card is added, and moves to the cards that were searched for, or to one that was chosen while out of sight. */
export function KeepInView({ count, focusId, found }: { count: number; focusId: string | null; found: ReadonlySet<string> | null }) {
  const { fitView, getInternalNode, getZoom, setCenter } = useReactFlow()
  const store = useStoreApi()
  const still = useMediaQuery("(prefers-reduced-motion: reduce)")
  const before = useRef(count)
  const duration = still ? 0 : 300

  useEffect(() => {
    const grew = count > before.current
    before.current = count
    if (!grew) return
    // The new card has to be measured first.
    const timer = setTimeout(() => void fitView({ ...FIT, duration }), 60)
    return () => clearTimeout(timer)
  }, [count, duration, fitView])

  const wanted = found ? [...found].sort().join() : ""
  useEffect(() => {
    if (!wanted) return
    // After a pause in the typing, or the view would jump with every letter.
    const timer = setTimeout(() => void fitView({ ...FIT, nodes: wanted.split(",").map((id) => ({ id })), duration }), 250)
    return () => clearTimeout(timer)
  }, [wanted, duration, fitView])

  useEffect(() => {
    const node = focusId ? getInternalNode(focusId) : undefined
    if (!node?.measured.width || !node.measured.height) return
    const { width, height, transform } = store.getState()
    const [x, y, zoom] = transform
    const { x: left, y: top } = node.internals.positionAbsolute
    const [cx, cy] = [left + node.measured.width / 2, top + node.measured.height / 2]
    const [sx, sy] = [cx * zoom + x, cy * zoom + y]
    if (sx < 0 || sy < 0 || sx > width || sy > height) void setCenter(cx, cy, { zoom: getZoom(), duration })
  }, [focusId, duration, getInternalNode, getZoom, setCenter, store])
  return null
}
