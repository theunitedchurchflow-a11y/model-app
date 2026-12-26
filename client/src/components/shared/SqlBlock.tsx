import { Check, Copy } from "lucide-react"
import { useState } from "react"
import { cn } from "../../utils/cn"
import { IconButton } from "./Button"

const KEYWORDS =
  /\b(SELECT|FROM|INNER JOIN|LEFT JOIN|RIGHT JOIN|ON DELETE (?:CASCADE|RESTRICT|SET NULL)|ON|WHERE|AND|ORDER BY|AS|IN|IS NULL|IS|NULL|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM|CREATE TABLE|PRIMARY KEY|FOREIGN KEY|REFERENCES|UNIQUE|NOT NULL|DISTINCT|TOP|EXISTS|CASE WHEN|THEN|ELSE|END|COUNT|GROUP BY|OFFSET|FETCH NEXT|ROWS ONLY|ROWS|LIKE|OR|NOT|LOWER)\b/g

/** A short SQL statement with its keywords picked out. Longer code goes to the editor. */
export function SqlBlock({ sql, className }: { sql: string; className?: string }) {
  return (
    <div className={cn("group/sql relative rounded-lg border bg-subtle", className)}>
      <pre className="scroll-slim overflow-x-auto p-3 pr-11 font-mono text-[12.5px] leading-relaxed">
        <code>
          {sql.split(KEYWORDS).map((part, i) =>
            i % 2 === 1 ? (
              <b key={i} className="font-medium text-rel">
                {part}
              </b>
            ) : (
              part
            ),
          )}
        </code>
      </pre>
      <CopyButton text={sql} className="absolute right-1.5 top-1.5" />
    </div>
  )
}

export function CopyButton({ text, className, label = "Copy" }: { text: string; className?: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }
  return (
    <IconButton label={copied ? "Copied" : label} data-cy="copy" className={cn("size-7", className)} onClick={() => void copy()}>
      {copied ? <Check className="text-ok" /> : <Copy />}
    </IconButton>
  )
}
