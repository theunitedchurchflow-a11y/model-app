import { Braces, Database, Download, FileCode, FileImage, FileText, Shapes } from "lucide-react"
import { useToast } from "../../contexts/ToastContext"
import { codeText, generateCode, type CodeTarget } from "../../engine/codegen"
import { useWorkspace } from "../../stores/workspace.store"
import { errorMessage } from "../../utils/errors"
import { fileName, saveFile } from "../../utils/saveFile"
import { zip } from "../../utils/zip"
import { exportDiagram, type PictureFormat } from "../canvas/exportDiagram"
import { Button } from "../shared/Button"
import { Menu } from "../shared/Menu"

export function ExportMenu() {
  const doc = useWorkspace((s) => s.doc)
  const name = useWorkspace((s) => s.name)
  const { notify } = useToast()
  const base = fileName(name)
  const picture = (format: PictureFormat) => void exportDiagram(doc, name, format).catch((err: unknown) => notify(errorMessage(err), "error"))
  const classes = (target: CodeTarget) =>
    saveFile(zip(generateCode(doc, target, null).map((f) => ({ name: f.name, text: `${codeText(f)}\n` }))), `${base}-${target}.zip`)
  const single = (target: CodeTarget, file: string) => {
    const found = generateCode(doc, target, null).find((f) => f.name === file)
    if (found) saveFile(`${codeText(found)}\n`, `${base}-${file}`)
  }
  return (
    <Menu
      trigger={
        <Button size="sm" data-cy="export-menu" aria-label="Export" disabled={doc.entities.length === 0} icon={<Download className="size-4" />}>
          <span className="max-xl:hidden">Export</span>
        </Button>
      }
      items={[
        { name: "export-png", label: "Diagram as PNG", icon: <FileImage />, onSelect: () => picture("png") },
        { name: "export-svg", label: "Diagram as SVG", icon: <Shapes />, onSelect: () => picture("svg") },
        { name: "export-pdf", label: "Diagram as PDF", icon: <FileText />, onSelect: () => picture("pdf") },
        { name: "export-sql", label: "SQL tables", icon: <Database />, separated: true, onSelect: () => single("sql", "schema.sql") },
        { name: "export-prisma", label: "Prisma schema", icon: <FileCode />, onSelect: () => single("prisma", "schema.prisma") },
        { name: "export-efcore", label: "C# EF Core (zip)", icon: <FileCode />, onSelect: () => classes("efcore") },
        { name: "export-typeorm", label: "TypeORM (zip)", icon: <FileCode />, onSelect: () => classes("typeorm") },
        {
          name: "export-json",
          label: "Project file, to import again",
          icon: <Braces />,
          separated: true,
          onSelect: () => saveFile(JSON.stringify({ relatedb: 1, name, doc }, null, 2), `${base}.relatedb.json`, "application/json"),
        },
      ]}
    />
  )
}
