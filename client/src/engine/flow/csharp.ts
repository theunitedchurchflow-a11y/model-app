/** Reads C# classes, their methods and the statements inside them. It knows just enough of the language to follow a request through the code. */

export interface CodeFile {
  path: string
  text: string
}

export interface Param {
  name: string
  type: string
  /** The value it gets when the caller leaves it out. */
  fallback?: string
  /** `params`: takes any number of values. */
  isList: boolean
}

export interface TypeRef {
  name: string
  args: string[]
}

export interface Method {
  name: string
  returns: string
  params: Param[]
  attributes: string
  /** The first line, without the body. */
  signature: string
  /** With its first line and its body. */
  code: string
  body: string
  /** `=> value` instead of a block. */
  isShort: boolean
  line: number
  bodyLine: number
}

export interface ClassInfo {
  name: string
  generics: string[]
  kind: string
  bases: TypeRef[]
  attributes: string
  /** What it is given when it is created. */
  inject: Param[]
  properties: { name: string; type: string; value: string }[]
  methods: Method[]
  /** The code that runs when it is created. */
  setup: string
  path: string
  line: number
  /** The first line of the class. */
  header: string
}

const NOT_CODE = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"""[\s\S]*?"""|(?:\$@|@\$|@)"(?:""|[^"])*"|\$?"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])+'/g

/** The same text, with comments and the inside of strings blank. Every position stays the same, and brackets in them do not count. */
export const blank = (text: string): string =>
  text.replace(NOT_CODE, (m) => (m[0] === "/" ? m.replace(/[^\n]/g, " ") : `"${m.slice(1, -1).replace(/[^\n]/g, " ")}"`))

const OPEN = "([{"
const CLOSE = ")]}"

/** The position of the bracket that closes the one at `open`. */
export function closing(masked: string, open: number): number {
  let depth = 0
  for (let i = open; i < masked.length; i++) {
    if (OPEN.includes(masked[i])) depth++
    else if (CLOSE.includes(masked[i]) && --depth === 0) return i
  }
  return masked.length
}

const skipSpace = (text: string, from: number): number => {
  let i = from
  while (i < text.length && /\s/.test(text[i])) i++
  return i
}

/** The position after the `>` that closes the `<` at `from`, or -1 when it only compares two things. */
function typesEnd(masked: string, from: number): number {
  let depth = 0
  for (let i = from; i < masked.length && /[\w\s,.?<>[\]()]/.test(masked[i]); i++) {
    if (masked[i] === "<") depth++
    if (masked[i] === ">" && --depth === 0) return i + 1
  }
  return -1
}

/** The comma in `Dictionary<Guid, string>` separates nothing, so types are blank here. */
function blankTypes(masked: string): string {
  let out = ""
  let from = 0
  for (let i = masked.indexOf("<"); i >= 0; i = masked.indexOf("<", i + 1)) {
    const end = /\w/.test(masked[i - 1] ?? "") ? typesEnd(masked, i) : -1
    if (end < 0) continue
    out += masked.slice(from, i) + "_".repeat(end - i)
    from = end
    i = end - 1
  }
  return out + masked.slice(from)
}

/** Splits at `mark` where it is inside no bracket. */
export function splitTop(text: string, mark: string): string[] {
  const masked = blankTypes(blank(text))
  const parts: string[] = []
  let start = 0
  for (let i = 0; i < masked.length; i++) {
    if (OPEN.includes(masked[i])) i = closing(masked, i)
    else if (masked.startsWith(mark, i)) {
      parts.push(text.slice(start, i))
      i += mark.length - 1
      start = i + 1
    }
  }
  return [...parts, text.slice(start)].map((p) => p.trim()).filter(Boolean)
}

export function readType(text: string): TypeRef {
  const m = /^(?:[\w.]+\.)?(\w+)\s*(?:<([\s\S]*)>)?/.exec(text.trim())
  return m ? { name: m[1], args: m[2] ? splitTop(m[2], ",") : [] } : { name: text.trim(), args: [] }
}

function readParams(text: string): Param[] {
  return splitTop(text, ",").flatMap((p) => {
    const bare = p.replace(/^(?:\[[^\]]*\]\s*)+/, "")
    const [declared, fallback] = splitTop(bare, "=")
    const m = /^((?:(?:params|this|ref|out|in|readonly)\s+)*)([\s\S]+?)\s+@?(\w+)$/.exec(declared ?? "")
    return m ? [{ name: m[3], type: m[2].replace(/\s+/g, " "), isList: /\bparams\b/.test(m[1]), ...(fallback ? { fallback } : {}) }] : []
  })
}

const MODIFIERS =
  /^(?:(?:public|private|protected|internal|static|async|virtual|override|sealed|abstract|readonly|new|partial|required|const|extern|unsafe|file)\s+)+/
const DECLARES = /(?:^|[\s;{}\])])(class|interface|struct|record(?:\s+(?:struct|class))?)\s+(\w+)/g

/** Where the name of a method ends in the first line of a member, or -1 when the member is no method. */
function openingOf(masked: string): number {
  let angle = 0
  for (let i = 0; i < masked.length; i++) {
    const c = masked[i]
    if (c === "<") angle++
    else if (c === ">" && masked[i - 1] !== "=") angle--
    else if (c === "{" || c === "=" || c === ";") return -1
    else if (c === "(" && angle === 0) {
      if (/[\w>]\s*$/.test(masked.slice(0, i)) && !/^\s*$/.test(masked.slice(0, i))) return i
      i = closing(masked, i)
    }
  }
  return -1
}

export function readClasses(file: CodeFile): ClassInfo[] {
  const { text } = file
  const masked = blank(text)
  const breaks: number[] = []
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) breaks.push(i)
  const lineOf = (at: number) => {
    let [low, high] = [0, breaks.length]
    while (low < high) {
      const mid = (low + high) >> 1
      if (breaks[mid] < at) low = mid + 1
      else high = mid
    }
    return low + 1
  }
  const found: ClassInfo[] = []

  const readMember = (from: number, to: number, into: ClassInfo) => {
    let at = skipSpace(masked, from)
    const first = at
    while (masked[at] === "[") at = skipSpace(masked, closing(masked, at) + 1)
    const attributes = text.slice(first, at)
    const start = at
    at += MODIFIERS.exec(masked.slice(at, to))?.[0].length ?? 0
    const rest = masked.slice(at, to)
    if (/^(?:class|interface|struct|record|enum|delegate|event)\b/.test(rest)) return
    const open = openingOf(rest)
    if (open < 0) {
      const m = /^([\w.<>,?[\]\s()]+?)\s+(\w+)\s*(?:\{|=>|=|;)/.exec(rest)
      if (m) into.properties.push({ name: m[2], type: m[1].replace(/\s+/g, " "), value: text.slice(at + m[0].length, to).trim() })
      return
    }
    const name = /(\w+)\s*(?:<[\w\s,]*>)?\s*$/.exec(rest.slice(0, open))
    if (!name) return
    const end = closing(rest, open)
    const params = readParams(text.slice(at + open + 1, at + end))
    if (name[1] === into.name) {
      into.inject.push(...params)
      into.setup = outdent(text, start, to)
      return
    }
    const opener = /\{|=>|;/.exec(rest.slice(end + 1))
    const opens = opener ? end + 1 + opener.index : rest.length
    const isShort = rest.startsWith("=>", opens)
    const hasBody = isShort || rest[opens] === "{"
    const body: [number, number] = !hasBody ? [to, to] : isShort ? [at + opens + 2, to] : [at + opens + 1, at + closing(rest, opens)]
    into.methods.push({
      name: name[1],
      returns: text.slice(at, at + name.index).trim(),
      params,
      attributes,
      signature: text.slice(start, at + opens).trim(),
      code: outdent(text, start, to),
      body: text.slice(...body),
      isShort,
      line: lineOf(start),
      bodyLine: lineOf(body[0]),
    })
  }

  const readFrom = (from: number, to: number) => {
    const pattern = new RegExp(DECLARES)
    pattern.lastIndex = from
    for (let m = pattern.exec(masked); m && m.index < to; m = pattern.exec(masked)) {
      const at = m.index + m[0].length - m[2].length
      let i = at + m[2].length
      let generics: string[] = []
      if (masked[i] === "<") {
        const end = masked.indexOf(">", i)
        generics = splitTop(text.slice(i + 1, end), ",")
        i = end + 1
      }
      i = skipSpace(masked, i)
      let inject: Param[] = []
      if (masked[i] === "(") {
        const end = closing(masked, i)
        inject = readParams(text.slice(i + 1, end))
        i = end + 1
      }
      const opens = /[{;]/.exec(masked.slice(i))
      if (!opens) return
      const open = i + opens.index
      const bases = /^\s*:([\s\S]*)$/.exec(text.slice(i, open).replace(/\bwhere\s[\s\S]*$/, ""))
      const before = Math.max(masked.lastIndexOf(";", at), masked.lastIndexOf("}", at), masked.lastIndexOf("{", at)) + 1
      const starts = skipSpace(masked, before)
      const attributes = /^(?:\[[\s\S]*?\]\s*)+/.exec(masked.slice(starts, at))?.[0].length ?? 0
      const info: ClassInfo = {
        name: m[2],
        generics,
        kind: m[1],
        bases: bases ? splitTop(bases[1], ",").map(readType) : [],
        attributes: text.slice(starts, starts + attributes),
        inject,
        properties: /^record/.test(m[1]) ? inject.map((p) => ({ name: p.name, type: p.type, value: "" })) : [],
        methods: [],
        setup: "",
        path: file.path,
        line: lineOf(at),
        header: text.slice(starts + attributes, open).trim(),
      }
      found.push(info)
      if (masked[open] === ";") {
        pattern.lastIndex = open
        continue
      }
      const end = closing(masked, open)
      let start = open + 1
      for (let k = open + 1; k < end; k++) {
        const c = masked[k]
        if (c === ";") {
          readMember(start, k + 1, info)
          start = k + 1
        } else if (OPEN.includes(c)) {
          k = closing(masked, k)
          // `{ get; set; } = 1;` goes on after the bracket.
          if (c === "{" && !"=,;)".includes(masked[skipSpace(masked, k + 1)] ?? "")) {
            readMember(start, k + 1, info)
            start = k + 1
          }
        }
      }
      readFrom(open + 1, end)
      pattern.lastIndex = end
    }
  }
  readFrom(0, text.length)
  return found
}

/** Text from the middle of a file, moved to the left edge. */
function outdent(text: string, from: number, to: number): string {
  const lead = /[ \t]*$/.exec(text.slice(0, from))![0]
  return text
    .slice(from, to)
    .split("\n")
    .map((l) => (l.startsWith(lead) ? l.slice(lead.length) : l))
    .join("\n")
    .trimEnd()
}

export interface Statement {
  kind: "if" | "loop" | "try" | "block" | "return" | "throw" | "line"
  /** The condition, the head of a loop, or all of a plain statement. */
  text: string
  /** Lines from the start of the body. */
  line: number
  children: Statement[]
  otherwise: Statement[]
}

/** The statements of a method, with those inside a block below it. */
export function readStatements(body: string, isShort = false): Statement[] {
  const masked = blank(body)
  const lineOf = (at: number) => body.slice(0, at).split("\n").length - 1
  const plain = (from: number, to: number): Statement => {
    const text = outdent(body, from, to).replace(/;$/, "")
    const kind = /^return\b/.test(text) ? "return" : /^throw\b/.test(text) ? "throw" : "line"
    return { kind, text, line: lineOf(from), children: [], otherwise: [] }
  }
  if (isShort) {
    const from = skipSpace(masked, 0)
    return [{ ...plain(from, body.trimEnd().length), kind: "return" }]
  }

  /** Reads one statement, and tells where the next one starts. */
  const readOne = (from: number): { statement: Statement | null; next: number } => {
    const at = skipSpace(masked, from)
    const rest = masked.slice(at)
    if (rest === "") return { statement: null, next: masked.length }
    if (rest[0] === ";") return { statement: null, next: at + 1 }
    if (rest[0] === "{") {
      const end = closing(masked, at)
      return { statement: { kind: "block", text: "", line: lineOf(at), children: readAll(at + 1, end), otherwise: [] }, next: end + 1 }
    }
    const word = /^(?:(if|foreach|for|while|using|lock|switch|fixed)\s*\(|(await\s+foreach)\s*\(|(try|do|finally)\s*\{|(catch)\b|else\b)/.exec(rest)
    if (!word) {
      for (let i = at; i < masked.length; i++) {
        if (masked[i] === ";") return { statement: plain(at, i + 1), next: i + 1 }
        if (!OPEN.includes(masked[i])) continue
        const opened = masked[i]
        i = closing(masked, i)
        // A function inside the method ends with its block, without a semicolon.
        if (opened === "{" && /^\w/.test(masked.slice(skipSpace(masked, i + 1))) && !/^(?:with|is|as|switch)\b/.test(masked.slice(skipSpace(masked, i + 1))))
          return { statement: null, next: i + 1 }
      }
      return { statement: plain(at, masked.length), next: masked.length }
    }
    const name = word[1] ?? (word[2] ? "foreach" : (word[3] ?? word[4] ?? "else"))
    let head = ""
    let next = at + name.length
    if (word[1] || word[2] || word[4]) {
      const open = masked.indexOf(word[4] ? "{" : "(", at)
      const paren = word[4] ? masked.indexOf("(", at) : open
      if (paren >= 0 && paren <= open) {
        const end = closing(masked, paren)
        head = body.slice(paren + 1, end).trim()
        next = end + 1
      }
      if (word[4]) next = masked.indexOf("{", next)
    }
    const inner = readOne(next)
    const children = inner.statement ? (inner.statement.kind === "block" ? inner.statement.children : [inner.statement]) : []
    next = inner.next
    let otherwise: Statement[] = []
    if (name === "if" && /^\s*else\b/.test(masked.slice(next))) {
      const other = readOne(masked.indexOf("else", next) + 4)
      otherwise = other.statement ? (other.statement.kind === "block" ? other.statement.children : [other.statement]) : []
      next = other.next
    }
    const kind = name === "if" ? "if" : /^(?:foreach|for|while|do)$/.test(name) ? "loop" : /^(?:try|catch|finally)$/.test(name) ? "try" : "block"
    return { statement: { kind, text: head, line: lineOf(at), children, otherwise }, next }
  }
  const readAll = (from: number, to: number): Statement[] => {
    const all: Statement[] = []
    for (let at = skipSpace(masked, from); at < to;) {
      const { statement, next } = readOne(at)
      if (statement) all.push(statement)
      at = skipSpace(masked, Math.max(next, at + 1))
    }
    return all
  }
  return readAll(0, masked.length)
}

/** The position after `<…>`, or `from` when no types are given there. */
function afterTypes(masked: string, from: number): number {
  const end = masked[from] === "<" ? typesEnd(masked, from) : -1
  return end > 0 && masked[skipSpace(masked, end)] === "(" ? end : from
}

export interface Call {
  name: string
  /** `Set` in `Set<User>()` has `User` here. */
  types: string[]
  /** Null for a property, which takes nothing. */
  args: string[] | null
}

/** `a.B.C(x)` read from the position after `a`. */
export function readCalls(text: string, masked: string, from: number): { calls: Call[]; end: number } {
  const calls: Call[] = []
  let end = from
  for (;;) {
    const m = /^\s*[!?]?\s*\.\s*(\w+)/.exec(masked.slice(end, end + 400))
    if (!m) return { calls, end }
    end += m[0].length
    const after = afterTypes(masked, end)
    const types = after > end ? splitTop(text.slice(end + 1, after - 1), ",") : []
    end = after
    const open = skipSpace(masked, end)
    if (masked[open] !== "(") {
      calls.push({ name: m[1], types, args: null })
      continue
    }
    const close = closing(masked, open)
    calls.push({ name: m[1], types, args: splitTop(text.slice(open + 1, close), ",") })
    end = close + 1
  }
}

/** `d => d.Id == id` in two halves. */
export function readLambda(text: string): { param: string; body: string } | null {
  const m = /^\(?\s*(\w+)\s*\)?\s*=>\s*([\s\S]+)$/.exec(text.trim())
  return m ? { param: m[1], body: m[2].trim() } : null
}
