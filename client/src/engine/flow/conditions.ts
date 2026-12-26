import { readLambda, splitTop } from "./csharp"

/** A filter such as `u => u.Name == name && u.IsActive`, taken apart. Its words, its SQL and its speed are all worked out from this. */

export type Side = { column: string[]; lowered: boolean } | { value: string }

export type Condition =
  | { kind: "and" | "or"; parts: Condition[] }
  | { kind: "not"; part: Condition }
  | { kind: "compare"; left: Side; sign: string; right: Side }
  | { kind: "in"; column: Side; list: string }
  | { kind: "like"; column: Side; how: "Contains" | "StartsWith" | "EndsWith"; value: string }
  /** Only a part of it is understood, such as a condition on the rows of another table. */
  | { kind: "text"; text: string }

export const isColumn = (side: Side): side is { column: string[]; lowered: boolean } => "column" in side

const bare = (text: string): string => {
  const t = text.trim()
  if (!t.startsWith("(") || !t.endsWith(")")) return t
  // `(a) || (b)` starts and ends with brackets that are no pair.
  const parts = ["||", "&&"].some((mark) => splitTop(t, mark).length > 1)
  let depth = 0
  for (let i = 0; i < t.length - 1; i++) {
    if (t[i] === "(") depth++
    if (t[i] === ")" && --depth === 0) return t
  }
  return parts ? t : bare(t.slice(1, -1))
}

function readSide(text: string, param: string): Side {
  const t = bare(text).replace(/!(?=\.|$)/g, "")
  const m = new RegExp(`^${param}((?:\\??\\.\\w+)+)(\\(\\))?$`).exec(t)
  if (!m) return { value: t }
  const column = m[1].replace(/\?/g, "").split(".").filter(Boolean)
  const lowered = Boolean(m[2]) && /^To(?:Lower|Upper)(?:Invariant)?$/.test(column.at(-1)!)
  if (m[2] && !lowered && column.at(-1) !== "Trim") return { value: t }
  if (m[2]) column.pop()
  return column.length > 0 ? { column: column.filter((c, i) => i === 0 || c !== "Value"), lowered } : { value: t }
}

function read(text: string, param: string): Condition {
  const t = bare(text)
  for (const [mark, kind] of [
    ["||", "or"],
    ["&&", "and"],
  ] as const) {
    const parts = splitTop(t, mark)
    if (parts.length > 1) return { kind, parts: parts.map((p) => read(p, param)) }
  }
  if (/^!(?!=)/.test(t)) return { kind: "not", part: read(t.slice(1), param) }
  const side = (s: string) => readSide(s, param)
  for (const sign of ["==", "!=", ">=", "<=", " > ", " < "]) {
    const [left, right, more] = splitTop(t, sign)
    if (right && !more) return { kind: "compare", left: side(left), sign: sign.trim(), right: side(right) }
  }
  const isNull = /^([\s\S]+?)\s+is\s+(not\s+)?null$/.exec(t)
  if (isNull) return { kind: "compare", left: side(isNull[1]), sign: isNull[2] ? "!=" : "==", right: { value: "null" } }
  const same = /^string\.Equals\(([\s\S]+)\)$/i.exec(t)
  if (same) {
    const [left, right] = splitTop(same[1], ",")
    if (right) return { kind: "compare", left: side(left), sign: "==", right: side(right) }
  }
  const call = /^([\s\S]+?)!?\??\.(Contains|StartsWith|EndsWith|Equals)\(([\s\S]+)\)$/.exec(t)
  if (call) {
    const [, on, how, given] = call
    const [subject, inside] = [side(on), side(splitTop(given, ",")[0] ?? "")]
    if (how === "Equals") return { kind: "compare", left: subject, sign: "==", right: inside }
    if (how === "Contains" && isColumn(inside) && !isColumn(subject)) return { kind: "in", column: inside, list: subject.value }
    if (isColumn(subject) && !isColumn(inside)) return { kind: "like", column: subject, how: how as "Contains", value: inside.value }
  }
  const flag = side(t)
  if (isColumn(flag) && flag.column.at(-1) === "HasValue")
    return { kind: "compare", left: { ...flag, column: flag.column.slice(0, -1) }, sign: "!=", right: { value: "null" } }
  return isColumn(flag) ? { kind: "compare", left: flag, sign: "==", right: { value: "true" } } : { kind: "text", text: t }
}

/** Null when the filter is not written there, because the caller passes it in. */
export function readCondition(filter: string): Condition | null {
  const lambda = readLambda(filter)
  return lambda && read(lambda.body, lambda.param)
}
