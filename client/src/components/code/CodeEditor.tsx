import { useEffect, useRef } from "react"
import { useTheme } from "../../contexts/ThemeContext"
import type { CodeLanguage } from "../../engine/codegen/common"
import { monaco } from "./monaco"

interface CodeEditorProps {
  value: string
  language: CodeLanguage | "json"
  label: string
  /** Lines (1-based) that have an explanation. They get a mark in the margin. */
  notedLines?: number[]
  activeLine?: number | null
  onLine?: (line: number) => void
}

/** A read-only Monaco editor. Loaded on demand, because it is by far the largest part of the app. */
export default function CodeEditor({ value, language, label, notedLines, activeLine = null, onLine }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const marks = useRef<monaco.editor.IEditorDecorationsCollection | null>(null)
  const report = useRef(onLine)
  const { theme } = useTheme()

  useEffect(() => {
    report.current = onLine
  }, [onLine])

  useEffect(() => {
    const created = monaco.editor.create(host.current!, {
      readOnly: true,
      domReadOnly: true,
      automaticLayout: true,
      minimap: { enabled: false },
      fontFamily: '"IBM Plex Mono", Consolas, monospace',
      fontSize: 13,
      lineHeight: 21,
      scrollBeyondLastLine: false,
      renderLineHighlight: "none",
      glyphMargin: true,
      folding: false,
      contextmenu: false,
      overviewRulerLanes: 0,
      padding: { top: 12, bottom: 12 },
      scrollbar: { alwaysConsumeMouseWheel: false },
      unicodeHighlight: { ambiguousCharacters: false },
    })
    editor.current = created
    marks.current = created.createDecorationsCollection()
    const sub = created.onMouseDown((e) => e.target.position && report.current?.(e.target.position.lineNumber))
    return () => {
      sub.dispose()
      created.getModel()?.dispose()
      created.dispose()
      editor.current = null
    }
  }, [])

  useEffect(() => monaco.editor.setTheme(theme === "dark" ? "relatedb-dark" : "relatedb-light"), [theme])

  useEffect(() => {
    const old = editor.current?.getModel()
    editor.current?.setModel(monaco.editor.createModel(value, language))
    old?.dispose()
  }, [value, language])

  useEffect(() => {
    editor.current?.updateOptions({ ariaLabel: label })
  }, [label])

  useEffect(() => {
    marks.current?.set([
      ...(notedLines ?? []).map((n) => ({ range: new monaco.Range(n, 1, n, 1), options: { glyphMarginClassName: "code-note-mark", isWholeLine: true } })),
      ...(activeLine ? [{ range: new monaco.Range(activeLine, 1, activeLine, 1), options: { isWholeLine: true, className: "code-active-line" } }] : []),
    ])
    if (activeLine) editor.current?.revealLineInCenterIfOutsideViewport(activeLine)
  }, [notedLines, activeLine, value])

  return <div ref={host} className="size-full" />
}
