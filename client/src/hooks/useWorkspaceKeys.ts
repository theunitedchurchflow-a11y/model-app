import { useEffect } from "react"
import { useWorkspace } from "../stores/workspace.store"

/** Undo and redo from the keyboard. Inside a text field the browser's own undo is left alone. */
export function useWorkspaceKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest("input, textarea, select, [contenteditable='true'], [role='dialog']") || !(e.ctrlKey || e.metaKey) || e.altKey) return
      const key = e.key.toLowerCase()
      const { undo, redo } = useWorkspace.getState()
      if (key === "z" && !e.shiftKey) undo()
      else if ((key === "z" && e.shiftKey) || key === "y") redo()
      else return
      e.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
}
