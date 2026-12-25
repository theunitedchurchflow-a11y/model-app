import { Fragment, type ReactNode } from "react"
import { GLOSSARY, isGlossaryKey } from "../../engine/teach/glossary"
import { Code } from "./Display"
import { Tip } from "./Tip"

const TOKEN = /(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|`[^`]+`)/

/** Our own small notation: `**bold**`, `` `code` ``, and `[[glossary-key|shown text]]`, which explains itself on hover or focus. */
export function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split(TOKEN).map((part, i) => (
        <Fragment key={i}>{render(part)}</Fragment>
      ))}
    </>
  )
}

function render(part: string): ReactNode {
  if (part.startsWith("**") && part.length > 4)
    return (
      <strong className="font-semibold">
        <RichText text={part.slice(2, -2)} />
      </strong>
    )
  if (part.startsWith("`") && part.length > 2) return <Code>{part.slice(1, -1)}</Code>
  if (!part.startsWith("[[")) return part
  const [key, label] = part.slice(2, -2).split("|")
  const shown = <RichText text={label ?? key.replace(/-/g, " ")} />
  return isGlossaryKey(key) ? <Term name={key}>{shown}</Term> : shown
}

export function Term({ name, children }: { name: keyof typeof GLOSSARY; children: ReactNode }) {
  const { term, meaning } = GLOSSARY[name]
  return (
    <Tip
      side="top"
      text={
        <>
          <b className="font-semibold">{term}.</b> {meaning}
        </>
      }
    >
      <button type="button" data-cy={`term-${name}`} className="cursor-help underline decoration-fg-faint decoration-dotted underline-offset-[3px]">
        {children}
      </button>
    </Tip>
  )
}
