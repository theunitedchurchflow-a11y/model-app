import { showCell } from "../../engine/linking"
import type { QueryResult } from "../../engine/query"
import { cn } from "../../utils/cn"

export function ResultTable({ result, hovered, onHover }: { result: QueryResult; hovered: number | null; onHover: (index: number | null) => void }) {
  if (result.groups) return <GroupedResult groups={result.groups} />
  const tables = result.columns.reduce<{ name: string; span: number }[]>((all, c, i) => {
    const alias = c.key.split(".")[0]
    if (i > 0 && result.columns[i - 1].key.split(".")[0] === alias) all[all.length - 1].span++
    else all.push({ name: c.table, span: 1 })
    return all
  }, [])
  return (
    <div>
      <h3 className="mb-2 text-[13px] font-semibold">
        Result{" "}
        <span className="tabular font-normal text-fg-muted">
          ({result.rows.length} {result.rows.length === 1 ? "row" : "rows"})
        </span>
      </h3>
      <div className="scroll-slim overflow-x-auto rounded-lg border bg-surface">
        <table data-cy="query-result" className="w-full border-separate border-spacing-0 font-mono text-[12.5px]">
          <thead>
            <tr>
              {tables.map((t, i) => (
                <th
                  key={`${t.name}${i}`}
                  colSpan={t.span}
                  scope="colgroup"
                  className={cn("border-b px-3 py-1.5 text-left font-sans font-semibold", i > 0 && "border-l")}
                >
                  {t.name}
                </th>
              ))}
            </tr>
            <tr>
              {result.columns.map((c, i) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(
                    "whitespace-nowrap border-b px-3 py-1 text-left font-medium text-fg-muted",
                    i > 0 && result.columns[i - 1].key.split(".")[0] !== c.key.split(".")[0] && "border-l",
                  )}
                >
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, i) => (
              <tr
                key={Object.values(row.sources).join("|")}
                onMouseEnter={() => onHover(i)}
                onMouseLeave={() => onHover(null)}
                className={cn("transition-colors", hovered === i && "bg-rel-soft")}
              >
                {result.columns.map((c, ci) => {
                  const missing = row.sources[c.key.split(".")[0]] === null
                  return (
                    <td
                      key={c.key}
                      className={cn(
                        "max-w-48 truncate whitespace-nowrap px-3 py-1",
                        missing && "bg-warn-soft italic text-warn",
                        ci > 0 && result.columns[ci - 1].key.split(".")[0] !== c.key.split(".")[0] && "border-l",
                      )}
                    >
                      {showCell(row.cells[c.key])}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {result.rows.length === 0 && <p className="px-3 py-4 text-fg-muted">No rows match.</p>}
      </div>
      {result.rows.length > 0 && <p className="mt-2 text-[13px] text-fg-muted">Point at a result row to see where it came from.</p>}
    </div>
  )
}

function GroupedResult({ groups }: { groups: NonNullable<QueryResult["groups"]> }) {
  return (
    <div>
      <h3 className="mb-2 text-[13px] font-semibold">What your code receives</h3>
      <ul className="divide-y rounded-lg border bg-surface">
        {groups.map((g, i) => (
          <li key={`${g.label}${i}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3 px-3 py-2">
            <b className="truncate font-medium">{g.label}</b>
            {g.items.length === 0 ? <span className="text-fg-faint">none</span> : <span>{g.items.join(", ")}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}
