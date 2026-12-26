import { targetOf, type CodeBase } from "./codeBase"
import { isColumn, readCondition, type Condition, type Side } from "./conditions"
import { readLambda, splitTop } from "./csharp"
import type { DbQuery } from "./queries"
import { selected } from "./words"

/** About the SQL that Entity Framework writes for a query. Its own is longer, with the same meaning. */

const parameter = (text: string): string => {
  const t = text.replace(/!/g, "").trim()
  if (/^\d+$/.test(t)) return t
  if (/^"[^"]*"$/.test(t)) return `'${t.slice(1, -1)}'`
  if (t === "true" || t === "false") return t === "true" ? "1" : "0"
  if (/^[A-Z]\w*\.[A-Z]\w*$/.test(t)) return `'${t.split(".")[1]}'`
  const words = t.replace(/\.(?:Value|GetValueOrDefault\(\)|ToString\(\)|To(?:Lower|Upper)(?:Invariant)?\(\)|Trim\(\))/g, "").match(/\w+/g)
  return `@${words?.at(-1) ?? "value"}`
}

class Sql {
  readonly joins = new Map<string, string>()
  private readonly query: DbQuery
  private readonly base: CodeBase

  constructor(query: DbQuery, base: CodeBase) {
    this.query = query
    this.base = base
  }

  /** `SequenceVersion.SequenceId` is a column of another table, which then has to be joined. */
  column(path: string[]): string {
    if (path.length === 1) return path[0]
    const nav = path[0]
    const type = this.base.entity(this.query.entity)?.properties.get(nav)
    const target = type ? targetOf(type) : undefined
    // A value object is stored in the same table, as `Cost_Data`.
    if (!target || !this.base.entity(target.name)?.properties.has("Id")) return path.join("_")
    this.join(nav, target.name, false)
    return path.join(".")
  }

  join(nav: string, target: string, isMany: boolean): void {
    const { entity } = this.query
    const own = this.base.tableName(entity)
    if (!this.joins.has(nav))
      this.joins.set(nav, `LEFT JOIN ${this.base.tableName(target)} AS ${nav} ON ${isMany ? `${nav}.${entity}Id = ${own}.Id` : `${nav}.Id = ${own}.${nav}Id`}`)
  }

  side(side: Side): string {
    if (!isColumn(side)) return parameter(side.value)
    return side.lowered ? `LOWER(${this.column(side.column)})` : this.column(side.column)
  }

  condition(c: Condition): string {
    switch (c.kind) {
      case "and":
        return c.parts.map((p) => (p.kind === "or" ? `(${this.condition(p)})` : this.condition(p))).join("\n  AND ")
      case "or":
        return c.parts.map((p) => this.condition(p)).join(" OR ")
      case "not":
        return `NOT (${this.condition(c.part)})`
      case "in":
        return `${this.side(c.column)} IN (${parameter(c.list)})`
      case "like": {
        const value = parameter(c.value)
        return `${this.side(c.column)} LIKE ${c.how === "StartsWith" ? "" : "'%' + "}${value}${c.how === "EndsWith" ? "" : " + '%'"}`
      }
      case "text":
        return `/* ${c.text.replace(/\s+/g, " ").slice(0, 70)} */`
      case "compare": {
        if (!isColumn(c.right) && c.right.value === "null") return `${this.side(c.left)} IS ${c.sign === "==" ? "" : "NOT "}NULL`
        return `${this.side(c.left)} ${{ "==": "=", "!=": "<>" }[c.sign] ?? c.sign} ${this.side(c.right)}`
      }
    }
  }
}

export function toSql(query: DbQuery, base: CodeBase): string {
  const table = base.tableName(query.entity)
  const sql = new Sql(query, base)
  const of = (op: RegExp) => query.stages.filter((s) => op.test(s.op))
  const where = of(/^Where$/).map((s) => {
    const c = s.args[0] ? readCondition(s.args[0]) : null
    return c ? (c.kind === "or" ? `(${sql.condition(c)})` : sql.condition(c)) : "/* the filter that the caller gives */"
  })
  const isSplit = of(/^AsSplitQuery$/).length > 0
  const more: string[] = []
  for (const s of of(/^Include$/)) {
    const nav = /^\w+!?\.(\w+)/.exec(readLambda(s.args[0] ?? "")?.body ?? "")?.[1]
    const type = nav ? base.entity(query.entity)?.properties.get(nav) : undefined
    if (!nav || !type) continue
    const { name, isMany } = targetOf(type)
    if (isMany && isSplit) more.push(`SELECT * FROM ${base.tableName(name)} WHERE ${query.entity}Id IN (…)`)
    else sql.join(nav, name, isMany)
  }
  const sort = of(/^(?:Order|Then)By/).flatMap((s) => {
    const path = readLambda(s.args[0] ?? "")
      ?.body.replace(/!/g, "")
      .split(".")
      .slice(1)
    return path?.length ? [`${sql.column(path)}${/Descending/.test(s.op) ? " DESC" : ""}`] : []
  })
  const grouped = of(/^GroupBy$/)[0]
  const groups = grouped
    ? [readLambda(grouped.args[0] ?? "")?.body.replace(/^new\s*\{|\}$/g, "") ?? ""].flatMap((g) => splitTop(g, ",")).map((g) => g.replace(/^.*\./, ""))
    : []
  const [skip, take] = [of(/^Skip$/)[0], of(/^Take$/)[0]]
  const { end } = query
  const isOne = /^(?:First|Single|Last|Find)/.test(end)
  const columns = selected(query)
  const listed = columns ? (columns.length === 0 ? "…" : columns.length > 5 ? `${columns.slice(0, 5).join(", ")}, …` : columns.join(", ")) : "*"
  const from = [`FROM ${table}`, ...sql.joins.values(), ...(where.length > 0 ? [`WHERE ${where.join("\n  AND ")}`] : [])]
  if (groups.length > 0) from.push(`GROUP BY ${groups.length > 5 ? `${groups.slice(0, 5).join(", ")}, …` : groups.join(", ")}`)

  if (/^Any/.test(end)) return `SELECT CASE WHEN EXISTS (\n  SELECT 1 ${from.join("\n  ")}\n) THEN 1 ELSE 0 END`
  if (/Count/.test(end)) return `SELECT COUNT(*)\n${from.join("\n")}`
  if (/^ExecuteDelete/.test(end)) return `DELETE ${from.join("\n")}`
  const top = isOne ? "TOP 1 " : take && !skip ? `TOP (${parameter(take.args[0] ?? "")}) ` : ""
  const lines = [`SELECT ${top}${listed}`, ...from]
  if (sort.length > 0) lines.push(`ORDER BY ${sort.join(", ")}`)
  if (skip) lines.push(`OFFSET ${parameter(skip.args[0] ?? "")} ROWS${take ? ` FETCH NEXT ${parameter(take.args[0] ?? "")} ROWS ONLY` : ""}`)
  return [lines.join("\n"), ...more].join("\n\n")
}
