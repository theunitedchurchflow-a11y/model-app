import { useId } from "react"
import { article, human, plural } from "../../engine/naming"
import type { DeleteRule } from "../../engine/types"
import { cn } from "../../utils/cn"
import { deleteRules } from "./deleteRules"

export function DeleteRulePicker({
  parent,
  child,
  value,
  required,
  onChange,
}: {
  parent: string
  child: string
  value: DeleteRule
  required: boolean
  onChange: (rule: DeleteRule) => void
}) {
  const name = useId()
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium">
        When {article(human(parent))} {human(parent)} is deleted
      </legend>
      <div className="divide-y rounded-lg border">
        {deleteRules(human(parent), human(plural(child))).map((r) => {
          const off = r.value === "set-null" && required
          return (
            <label key={r.value} className={cn("flex cursor-pointer gap-2.5 px-3 py-2", off && "cursor-default opacity-55")}>
              <input
                type="radio"
                name={name}
                data-cy={`rule-${r.value}`}
                className="mt-1 accent-[var(--rel)]"
                checked={value === r.value}
                disabled={off}
                onChange={() => onChange(r.value)}
              />
              <span>
                <b className="font-medium">{r.label}.</b>{" "}
                <span className="text-fg-muted">{off ? "Only for optional links, because the foreign key has to be allowed to be empty." : r.about}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
