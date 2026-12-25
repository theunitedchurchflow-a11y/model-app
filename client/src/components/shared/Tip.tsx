import { Tooltip } from "radix-ui"
import type { ReactNode } from "react"

export const TipProvider = ({ children }: { children: ReactNode }) => <Tooltip.Provider delayDuration={350}>{children}</Tooltip.Provider>

export function Tip({ text, children, side = "bottom" }: { text: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={6}
          collisionPadding={8}
          className="z-[90] max-w-72 animate-fade rounded-md bg-ink px-2.5 py-1.5 text-[13px] leading-snug text-on-ink shadow-pop"
        >
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
