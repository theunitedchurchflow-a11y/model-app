import { Ban, Eraser, Trash2 } from "lucide-react"
import { useMemo, type ReactNode } from "react"
import { simulateDelete, type DeletionStep } from "../../engine/deletion"
import { rowById, rowLabel, type RowRef } from "../../engine/linking"
import { entityById } from "../../engine/model"
import type { ProjectDoc } from "../../engine/types"
import { Button } from "../shared/Button"
import { Badge, Notice } from "../shared/Display"
import { Modal } from "../shared/Modal"

interface DeletePreviewProps {
  doc: ProjectDoc
  target: RowRef | null
  onClose: () => void
  onDelete: (after: ProjectDoc) => void
}

/** Shows what a delete would do, following every delete rule, before anything happens. */
export function DeletePreview({ doc, target, onClose, onDelete }: DeletePreviewProps) {
  const result = useMemo(() => (target && rowById(doc, target.entityId, target.rowId) ? simulateDelete(doc, target) : null), [doc, target])
  const entity = entityById(doc, target?.entityId)
  if (!target || !result || !entity) return null
  const name = rowLabel(entity, rowById(doc, target.entityId, target.rowId))
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={result.blocked ? `${name} cannot be deleted` : `Delete ${name}?`}
      footer={
        <>
          <Button data-cy="delete-cancel" onClick={onClose}>
            {result.blocked ? "Close" : "Keep it"}
          </Button>
          {!result.blocked && (
            <Button variant="danger" data-cy="delete-confirm" onClick={() => onDelete(result.after)}>
              Delete {result.deleted.length === 1 ? "record" : `${result.deleted.length} records`}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {result.blocked && (
          <Notice tone="danger" icon={<Ban className="text-danger" />}>
            The database refuses the whole delete, so nothing changes. These records still point to it, and their rule is <b>restrict</b>.
          </Notice>
        )}
        {result.blocked && <Steps doc={doc} steps={result.blockers} />}
        {!result.blocked && (
          <>
            <Group
              icon={<Trash2 className="text-danger" />}
              title={result.deleted.length === 1 ? "Only this record is deleted" : `${result.deleted.length} records are deleted`}
            >
              <Steps doc={doc} steps={result.deleted} />
            </Group>
            {result.emptied.length > 0 && (
              <Group
                icon={<Eraser className="text-warn" />}
                title={`${result.emptied.length} ${result.emptied.length === 1 ? "record stays" : "records stay"}, with an empty foreign key`}
              >
                <Steps doc={doc} steps={result.emptied} />
              </Group>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

const Group = ({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) => (
  <section>
    <h3 className="mb-2 flex items-center gap-2 font-medium [&_svg]:size-4">
      {icon}
      {title}
    </h3>
    {children}
  </section>
)

const Steps = ({ doc, steps }: { doc: ProjectDoc; steps: DeletionStep[] }) => (
  <ul className="scroll-slim max-h-64 divide-y overflow-y-auto rounded-lg border">
    {steps.map((s) => (
      <li key={`${s.entityId}/${s.rowId}/${s.relationshipId ?? ""}`} className="flex items-baseline gap-2.5 px-3 py-2">
        <Badge mono>{entityById(doc, s.entityId)?.name}</Badge>
        <span className="min-w-0">{s.text}</span>
      </li>
    ))}
  </ul>
)
