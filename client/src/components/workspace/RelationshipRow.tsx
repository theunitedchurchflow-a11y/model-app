import { relationshipType, titleOf, TYPE_LABEL, TYPE_SHORT } from "../../engine/model"
import type { ProjectDoc, Relationship } from "../../engine/types"
import { cn } from "../../utils/cn"
import { Badge } from "../shared/Display"

export function RelationshipRow({
  doc,
  relationship,
  active = false,
  onSelect,
}: {
  doc: ProjectDoc
  relationship: Relationship
  active?: boolean
  onSelect: (id: string) => void
}) {
  const type = relationshipType(relationship)
  return (
    <button
      type="button"
      data-cy="relationship-row"
      aria-pressed={active}
      title={TYPE_LABEL[type]}
      onClick={() => onSelect(relationship.id)}
      className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-hover", active && "bg-rel-soft hover:bg-rel-soft")}
    >
      <Badge tone="rel" mono className="w-9 justify-center">
        {TYPE_SHORT[type]}
      </Badge>
      <span className="min-w-0 truncate">{titleOf(doc, relationship)}</span>
    </button>
  )
}
