import * as monaco from "monaco-editor/editor/editor.api.js"
import "monaco-editor/basic-languages/monaco.contribution.js"
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker"

/** The editor core with syntax colouring only. The language services are megabytes this app has no use for. */
self.MonacoEnvironment = { getWorker: () => new EditorWorker() }

monaco.languages.register({ id: "prisma" })
monaco.languages.setMonarchTokensProvider("prisma", {
  keywords: ["model", "datasource", "generator", "enum"],
  types: ["Int", "BigInt", "String", "Boolean", "DateTime", "Decimal", "Float", "Json"],
  tokenizer: {
    root: [
      [/\/\/.*$/, "comment"],
      [/"[^"]*"/, "string"],
      [/@@?[\w.]+/, "annotation"],
      [/[A-Za-z_]\w*/, { cases: { "@keywords": "keyword", "@types": "type", "@default": "identifier" } }],
      [/\d+/, "number"],
    ],
  },
})

const theme = (
  base: "vs" | "vs-dark",
  c: Record<"bg" | "fg" | "faint" | "line" | "active" | "keyword" | "string" | "type" | "number" | "annotation", string>,
) => ({
  base,
  inherit: true,
  rules: [
    { token: "", foreground: c.fg },
    { token: "comment", foreground: c.faint, fontStyle: "italic" },
    { token: "keyword", foreground: c.keyword },
    { token: "string", foreground: c.string },
    { token: "type", foreground: c.type },
    { token: "number", foreground: c.number },
    { token: "annotation", foreground: c.annotation },
  ],
  colors: {
    "editor.background": `#${c.bg}`,
    "editorGutter.background": `#${c.bg}`,
    "editorLineNumber.foreground": `#${c.line}`,
    "editorLineNumber.activeForeground": `#${c.fg}`,
    "editor.lineHighlightBackground": `#${c.active}`,
    "editor.lineHighlightBorder": "#00000000",
  },
})

monaco.editor.defineTheme(
  "relatedb-light",
  theme("vs", {
    bg: "ffffff",
    fg: "14181c",
    faint: "69747f",
    line: "9aa3ac",
    active: "eef0f2",
    keyword: "0b716c",
    string: "1d7040",
    type: "1f5fbf",
    number: "9c3f00",
    annotation: "8f5200",
  }),
)
monaco.editor.defineTheme(
  "relatedb-dark",
  theme("vs-dark", {
    bg: "171b1f",
    fg: "eef1f3",
    faint: "8b96a0",
    line: "5c6770",
    active: "1f252a",
    keyword: "4fcfc3",
    string: "6bd193",
    type: "7fb2ff",
    number: "ffa766",
    annotation: "f0b44c",
  }),
)

export { monaco }
