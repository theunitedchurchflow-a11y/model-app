import { isColumn, readCondition, type Condition, type Side } from "./conditions"
import { readLambda, splitTop } from "./csharp"
import type { DbQuery, Stage } from "./queries"

/** Code in plain words. */

export const split = (name: string): string =>
  name
    .replace(/^_+/, "")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
/** `departmentExists` → `department exists`. */
export const spoken = (name: string): string => split(name).toLowerCase()
export const article = (name: string): string => (/^[AEIO]|^U(?!s|n[ij])/i.test(name) ? "an" : "a")
const short = (text: string, most = 60) => {
  const line = text.replace(/\s+/g, " ").trim()
  return line.length > most ? `${line.slice(0, most - 1)}…` : line
}

/** A value as it is meant: `request.DepartmentId` is the DepartmentId that was sent. */
export function valueWords(text: string): string {
  const t = text.replace(/!(?=\.|$|\))/g, "").trim()
  const sent =
    /^(?:request|command|query|cmd)\??\.((?:\w+\??\.)*\w+?)(?:\.(?:Value|GetValueOrDefault\(\)|ToString\(\)|Trim\(\)|To(?:Lower|Upper)(?:Invariant)?\(\)))*$/.exec(
      t,
    )
  if (sent) return `the ${sent[1].replace(/\?/g, "").split(".").at(-1)} that was sent`
  if (/^(?:null|true|false|\d+|"[^"]*")$/.test(t)) return t
  if (/^[A-Z]\w*\.[A-Z]\w*$/.test(t)) return t.split(".")[1]
  if (/^\w+$/.test(t)) return /^(?:id|ids)$/i.test(t) ? `the ${t}` : `the ${spoken(t)}`
  const member = /^(\w+)\.(\w+)(?:\.\w+\(\))?$/.exec(t)
  if (member) return `the ${member[2]} of the ${spoken(member[1])}`
  return short(t, 40)
}

const sideWords = (side: Side): string =>
  isColumn(side) ? (side.column.length > 1 ? `the ${side.column.at(-1)} of its ${side.column.slice(0, -1).join(" ")}` : side.column[0]) : valueWords(side.value)

const SIGN: Record<string, string> = { "==": "is", "!=": "is not", ">": "is more than", "<": "is less than", ">=": "is at least", "<=": "is at most" }

export function conditionWords(c: Condition): string {
  switch (c.kind) {
    case "and":
    case "or":
      return c.parts.map((p) => (p.kind === "or" && c.kind === "and" ? `(${conditionWords(p)})` : conditionWords(p))).join(` ${c.kind} `)
    case "not":
      return `not: ${conditionWords(c.part)}`
    case "in":
      return `${sideWords(c.column)} is one of ${valueWords(c.list)}`
    case "like":
      return `${sideWords(c.column)} ${{ Contains: "contains", StartsWith: "starts with", EndsWith: "ends with" }[c.how]} ${valueWords(c.value)}`
    case "text":
      return short(c.text)
    case "compare": {
      const [left, right] = isColumn(c.left) || !isColumn(c.right) ? [c.left, c.right] : [c.right, c.left]
      const isEmpty = !isColumn(right) && right.value === "null"
      if (isEmpty) return `${sideWords(left)} is ${c.sign === "==" ? "empty" : "filled in"}`
      if (!isColumn(right) && isColumn(left) && /^(?:true|false)$/.test(right.value))
        return `${sideWords(left)} is ${(right.value === "true") === (c.sign === "==") ? "true" : "false"}`
      return `${sideWords(left)} ${SIGN[c.sign] ?? c.sign} ${sideWords(right)}`
    }
  }
}

export function filterWords(filter: string): string {
  const c = readCondition(filter)
  return c ? conditionWords(c) : "it passes the filter that the caller gives"
}

/** A condition in a handler, such as `!departmentExists`. */
export function testWords(text: string): string {
  const t = text.trim()
  for (const [mark, word] of [
    ["||", "or"],
    ["&&", "and"],
  ]) {
    const parts = splitTop(t, mark)
    if (parts.length > 1) return parts.map(testWords).join(` ${word} `)
  }
  const not = /^!\s*([\w.]+)$/.exec(t)
  if (not) {
    const last = not[1].split(".").at(-1)!
    if (/Result$/i.test(not[1].split(".")[0]) && /IsValid$/.test(last)) return "something is filled in wrongly"
    if (/^IsSuccess/.test(last)) return "saving did not work"
    const exists = /^(\w+?)(?:Exists?|Found)$/.exec(last)
    return exists ? `there is no such ${spoken(exists[1])}` : `“${spoken(last)}” is false`
  }
  const exists = /^(\w+?)(?:Already)?Exists?$/.exec(t)
  if (exists) return `there already is such ${article(exists[1])} ${spoken(exists[1])}`
  if (/^\w+$/.test(t)) return `“${spoken(t)}” is true`
  const none = /^([\w.]+)\s*(?:==|is)\s*null$/.exec(t)
  if (none) return `${valueWords(none[1])} was not found`
  const some = /^([\w.]+)\s*(?:!=|is not)\s*null$/.exec(t)
  if (some) return `${valueWords(some[1])} is there`
  const count = /^([\w.]+?)\.(?:Count(?:\(\))?|Length)\s*(>|==|<=|!=)\s*0$/.exec(t)
  if (count) return `there ${count[2] === "==" || count[2] === "<=" ? "are no" : "are"} ${spoken(count[1].split(".").at(-1)!)}`
  const any = /^(!?)([\w.]+)\.Any\(\)$/.exec(t)
  if (any) return `there ${any[1] ? "are no" : "are"} ${spoken(any[2].split(".").at(-1)!)}`
  const compared = /^(\S+)\s*(==|!=|>=|<=|>|<)\s*(\S+)$/.exec(t)
  if (compared) return `${valueWords(compared[1])} ${SIGN[compared[2]]} ${valueWords(compared[3])}`
  return short(t)
}

const has = (query: DbQuery, op: RegExp): Stage | undefined => query.stages.find((s) => op.test(s.op))

export const filtersOf = (query: DbQuery): string[] => query.stages.filter((s) => s.op === "Where" && s.args[0]).map((s) => s.args[0])

/** The columns that `Select` keeps, or null when whole rows are read. */
export function selected(query: DbQuery): string[] | null {
  const select = query.stages.find((s) => s.op === "Select" || s.op === "SelectMany" || s.op === "ProjectTo")
  const lambda = select?.args[0] ? readLambda(select.args[0]) : null
  if (!select) return null
  if (!lambda) return []
  const open = lambda.body.search(/[{(]/)
  if (/^new\b/.test(lambda.body) && open >= 0)
    return splitTop(lambda.body.slice(open + 1, lambda.body.lastIndexOf(lambda.body[open] === "{" ? "}" : ")")), ",").map((p) => {
      const named = /^(\w+)\s*=(?!=)/.exec(p)
      return named ? named[1] : (/(\w+)!?$/.exec(p)?.[1] ?? p)
    })
  return [/(\w+)!?$/.exec(lambda.body.replace(/!?\.Value$/, ""))?.[1] ?? lambda.body]
}

/** What a query asks, as someone would say it. */
export function queryWords(query: DbQuery): string {
  const { entity, end } = query
  const one = `${article(entity)} ${entity}`
  const filters = filtersOf(query)
  const where = filters.length > 0 ? ` where ${filters.map(filterWords).join(", and ")}` : ""
  if (query.kind === "track") {
    const what = query.stages.at(-1)?.args[0]
    const named = what && /^\w+$/.test(what) ? ` (${what})` : ""
    if (/^Add/.test(end)) return `Note: add ${/Range/.test(end) ? `these ${entity} rows` : `this new ${entity}`}${named}. Nothing is sent yet.`
    if (/^Remove/.test(end)) return `Note: delete ${/Range/.test(end) ? `these ${entity} rows` : `this ${entity}`}${named}. Nothing is sent yet.`
    return `Note: ${/Range/.test(end) ? `these ${entity} rows` : `this ${entity}`} changed${named}. Nothing is sent yet.`
  }
  const columns = selected(query)
  const only = columns && columns.length > 0 && columns.length <= 3 ? `only the ${columns.join(" and ")} of ` : columns ? "a few columns of " : ""
  if (/^Any/.test(end)) return `Is there ${one}${where}?`
  if (/^All/.test(end)) return `Do all ${entity} rows pass the test?`
  if (/Count/.test(end)) return `How many ${entity} rows are there${where}?`
  if (/^(?:Sum|Max|Min|Average)/.test(end)) return `Work out the ${end.replace(/Async$/, "").toLowerCase()} over the ${entity} rows${where}.`
  if (/^ExecuteDelete/.test(end)) return `Delete every ${entity}${where}, at once.`
  if (/^ExecuteUpdate/.test(end)) return `Change every ${entity}${where}, at once.`
  if (/^(?:First|Single|Last|Find)/.test(end)) return `Get ${only}the ${entity}${where || " that comes first"}.`
  const page = has(query, /^Take$/) ? "one page of " : ""
  return `Get ${page}${only}${filters.length > 0 ? `every ${entity}${where}` : `all ${entity} rows`}.`
}

/** What one link of a query does to the rows. */
export function stageWords(stage: Stage): string {
  const [first = ""] = stage.args
  const body = readLambda(first)?.body.replace(/!/g, "") ?? ""
  const path = body.split(".").slice(1).join(" ")
  switch (stage.op) {
    case "Where":
      return `Keeps a row only when ${filterWords(first)}.`
    case "Include":
      return `Also brings the ${/\.(\w+)/.exec(body)?.[1] ?? first} that belong to each row.`
    case "ThenInclude":
      return `And one level deeper: the ${/\.(\w+)/.exec(body)?.[1] ?? first}.`
    case "Select":
    case "ProjectTo":
      return "Takes only the columns that are named here, instead of the whole row."
    case "SelectMany":
      return "Puts the lists inside the rows together into one list."
    case "OrderBy":
    case "ThenBy":
      return `Sorts by ${path || "a column"}, smallest first.`
    case "OrderByDescending":
    case "ThenByDescending":
      return `Sorts by ${path || "a column"}, largest first.`
    case "Skip":
      return "Passes over the rows of the pages before this one."
    case "Take":
      return `Stops after ${/^\d+$/.test(first) ? `${first} rows` : "one page of rows"}.`
    case "GroupBy":
      return "Puts rows with the same values together in one group."
    case "Distinct":
      return "Leaves out repeated rows."
    case "AsNoTracking":
    case "AsNoTrackingWithIdentityResolution":
      return "Only reading: Entity Framework does not keep a copy to watch for changes, which saves memory and time."
    case "AsSplitQuery":
      return "Asks for each included list in a question of its own, so that rows do not multiply."
    case "IgnoreQueryFilters":
      return "Also finds rows that are normally hidden, such as deleted ones."
    default:
      return `Applies ${split(stage.op).toLowerCase()}.`
  }
}

/** The opposite of a simple test, so that nobody has to read "not … is not". Null when it is not simple. */
function opposite(test: string): string | null {
  const text = test.trim()
  if (/&&|\|\||\?/.test(text)) return null
  if (/^!(?!=)/.test(text)) return text.slice(1).replace(/^\(([\s\S]*)\)$/, "$1")
  if (/\sis\s+not\s+/.test(text)) return text.replace(/\sis\s+not\s+/, " is ")
  if (/\sis\s+/.test(text)) return text.replace(/\sis\s+/, " is not ")
  if (/[!=]=/.test(text)) return text.replace(/([!=])=/, (_, sign: string) => (sign === "!" ? "==" : "!="))
  return /^[\w.]+$/.test(text) ? `!${text}` : null
}

/** When a part of the code is reached, such as `Only when the DepartmentId that was sent is empty`. */
export function whenWords(test: string): string {
  const not = /^not \(([\s\S]*)\)$/.exec(test.trim())
  if (!not) return `Only when ${testWords(test)}`
  const other = opposite(not[1])
  return other ? `Only when ${testWords(other)}` : `Only when this is not so: ${testWords(not[1])}`
}
