import { DropdownMenu } from "radix-ui"
import type { ReactNode } from "react"
import { cn } from "../../utils/cn"

export interface MenuItem {
  label: string
  icon?: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  /** Draws a line above this item. */
  separated?: boolean
  name: string
}

export function Menu({ trigger, items, align = "end", heading }: { trigger: ReactNode; items: MenuItem[]; align?: "start" | "end"; heading?: ReactNode }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className="z-[60] min-w-48 animate-pop rounded-lg border bg-surface p-1 shadow-pop"
        >
          {heading && <DropdownMenu.Label className="px-2.5 py-1.5 text-[13px] text-fg-muted">{heading}</DropdownMenu.Label>}
          {items.map((item) => (
            <div key={item.name}>
              {item.separated && <DropdownMenu.Separator className="my-1 h-px bg-line" />}
              <DropdownMenu.Item
                data-cy={item.name}
                disabled={item.disabled ?? false}
                onSelect={item.onSelect}
                className={cn(
                  "flex cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 py-1.5 outline-none data-[disabled]:cursor-default data-[highlighted]:bg-hover data-[disabled]:opacity-45 [&_svg]:size-4 [&_svg]:text-fg-faint",
                  item.danger && "text-danger [&_svg]:text-danger",
                )}
              >
                {item.icon}
                {item.label}
              </DropdownMenu.Item>
            </div>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
