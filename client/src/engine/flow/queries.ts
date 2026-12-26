import { findMethod, type CodeBase } from "./codeBase"
import { blank, closing, readCalls, readStatements, readType, splitTop, type Call, type Method, type Statement } from "./csharp"

/**
 * Follows the code of a repository to the queries that it sends. Values that the caller gives, such as a filter, are put
 * where the repository uses them, so that a generic `AnyAsync(predicate)` becomes the question that is really asked.
 */

/** One link of a query, such as `Where(u => u.Id == id)`. */
export interface Stage {
  op: string
  args: string[]
}

export interface DbQuery {
  /** `read` asks the database now. `track` only notes a change, which is sent when everything is saved. */
  kind: "read" | "track"
  entity: string
  stages: Stage[]
  /** What starts it, such as `ToListAsync`. Its filter, if it has one, is among the stages. */
  end: string
  /** The condition under which it is asked. */
  when: string | null
  /** What it is repeated for. */
  loop: string | null
  /** The repository method whose text holds it, and where. */
  method: string
  path: string
  line: number
}

type Value = { kind: "query"; entity: string; stages: Stage[] } | { kind: "text"; text: string } | { kind: "list"; items: string[] }
type Scope = Map<string, Value>
type Chain = ReturnType<CodeBase["lineage"]>

const ENDS =
  /^(?:ToList|ToArray|ToDictionary|ToHashSet|ToLookup|First|FirstOrDefault|Single|SingleOrDefault|Last|LastOrDefault|Any|All|Count|LongCount|Sum|Max|Min|Average|Contains|ExecuteDelete|ExecuteUpdate|Load|AsAsyncEnumerable|AsEnumerable)(?:Async)?$/
const TRACKS = /^(?:Add|AddRange|Update|UpdateRange|Remove|RemoveRange|Attach)(?:Async)?$/
/** These take a filter themselves: `First(x => …)` is `Where(x => …)` and then `First()`. */
const FILTERS = /^(?:First|FirstOrDefault|Single|SingleOrDefault|Last|LastOrDefault|Any|Count|LongCount)(?:Async)?$/
const NOTHING = /^(?:AsQueryable|ConfigureAwait|TagWith|IgnoreAutoIncludes)$/
const CONTEXT = /^_?\w*context$/i
const DEEPEST = 5

const isLambda = (text: string) => /^\(?\s*\w+\s*\)?\s*=>/.test(text)
/** Short enough to take the place of the name that stands for it. */
const isPlain = (text: string) => /^[\w.!?[\]]+(?:\([\w.,\s]*\))?$/.test(text) || /^"[^"]*"$/.test(text)

/** `EF.Property<Guid>(e, "Id")` is a roundabout way to write `e.Id`. */
const tidy = (text: string, base: CodeBase) =>
  text.replace(/\bEF\.Property<[^()]*>\(\s*(\w+)\s*,\s*([^()]+?)\s*\)/g, (all, item: string, key: string) => {
    const last = splitTop(key.replace(/^\w+\s*\?\?\s*/, ""), "??")[0] ?? key
    const name = /^"(\w+)"$/.exec(last)?.[1] ?? base.constant(/(\w+)$/.exec(last)?.[1] ?? "")
    return name ? `${item}.${name}` : all
  })

function fill(text: string, scope: Scope, base: CodeBase): string {
  const own = /^\(?\s*(\w+)\s*\)?\s*=>/.exec(text)?.[1]
  const filled = blank(text).replace(/(?<![\w.])\w+(?!\s*[(:])/g, (name) => {
    const value = name === own ? undefined : scope.get(name)
    return value?.kind === "text" && (text.trim() === name || isPlain(value.text)) ? value.text : name
  })
  // Text in quotes was blank while names were replaced. It is put back in order.
  const quoted = text.match(/\$?@?"(?:\\.|[^"\\])*"/g) ?? []
  let at = 0
  const whole = quoted.length > 0 ? filled.replace(/"[^"\n]*"/g, (q) => (/^"\s*"$/.test(q) ? (quoted[at++] ?? q) : q)) : filled
  return tidy(whole, base)
}

/** Expressions of which only a part runs: `a ? b : c`, `a || b` and `x switch { … }`. Null when it is none of them. */
export function partsOf(text: string): { when: string; text: string }[] | null {
  const masked = blank(text)
  const arms = /^[^({=]*?([\w.]+)\s+switch\s*\{/.exec(masked)
  if (arms) {
    const open = arms[0].length - 1
    return splitTop(text.slice(open + 1, closing(masked, open)), ",").flatMap((arm) => {
      const [pattern, ...value] = splitTop(arm, "=>")
      return value.length > 0 ? [{ when: pattern === "_" ? `${arms[1]} is anything else` : `${arms[1]} is ${pattern}`, text: value.join(" => ") }] : []
    })
  }
  const [condition, ...rest] = splitTop(text, " ? ")
  const sides = rest.length > 0 ? splitTop(rest.join(" ? "), " : ") : []
  if (sides.length === 2)
    return [
      { when: "", text: condition },
      { when: condition, text: sides[0] },
      { when: `not (${condition})`, text: sides[1] },
    ]
  for (const mark of ["||", "&&"]) {
    const [first, ...others] = splitTop(text, mark)
    if (others.length > 0)
      return [
        { when: "", text: first },
        { when: mark === "&&" ? first : `not (${first})`, text: others.join(` ${mark} `) },
      ]
  }
  return null
}

export function queriesOf(base: CodeBase, chain: Chain, call: { name: string; args: string[] }): { queries: DbQuery[]; found: ReturnType<typeof findMethod> } {
  const found = findMethod(chain, call.name, call.args)
  if (!found) return { queries: [], found }
  const run = new Run(base, chain)
  run.method(found.method, found.info.path, found.types, call.args.length > 0 || found.method.params.length === 0 ? call.args : null, 0)
  return { queries: run.queries, found }
}

/** The queries of a method on its own, without a caller to say what the filter is. */
export function queriesIn(base: CodeBase, chain: Chain, method: Method): DbQuery[] {
  const holder = chain.find((c) => c.info.methods.includes(method))
  if (!holder) return []
  const run = new Run(base, chain)
  run.method(method, holder.info.path, holder.types, null, 0)
  return run.queries
}

/** For a handler that uses the database context itself. Each line builds on the ones before it. */
export function lineReader(base: CodeBase, chain: Chain): (text: string, line: number) => DbQuery[] {
  const run = new Run(base, chain)
  const scope: Scope = new Map()
  return (text, line) => {
    const before = run.queries.length
    run.line(text, line, scope)
    return run.queries.slice(before)
  }
}

class Run {
  readonly queries: DbQuery[] = []
  private readonly base: CodeBase
  private readonly chain: Chain
  private when: string[] = []
  private loop: string | null = null
  private at = { method: "", path: "", line: 0 }

  constructor(base: CodeBase, chain: Chain) {
    this.base = base
    this.chain = chain
  }

  /** `args` is null when nobody calls it, so that nothing is known about its parameters. */
  method(method: Method, path: string, types: Map<string, string>, args: (string | Value)[] | null, depth: number): Value | undefined {
    const scope: Scope = new Map([...types].map(([name, text]) => [`<${name}>`, { kind: "text", text }]))
    method.params.forEach((p, i) => {
      const named = args?.find((a) => typeof a === "string" && a.startsWith(`${p.name}:`)) as string | undefined
      const given = named ? named.slice(p.name.length + 1).trim() : args?.[i]
      if (p.isList) {
        const items = args?.slice(i).filter((a) => typeof a === "string")
        if (items) scope.set(p.name, { kind: "list", items })
      } else if (typeof given === "object") scope.set(p.name, given)
      else if (given !== undefined) scope.set(p.name, { kind: "text", text: given })
      else if (p.fallback !== undefined) scope.set(p.name, { kind: "text", text: p.fallback.replace(/!$/, "") })
      if (args === null && /\bIQueryable</.test(p.type)) {
        const entity = readType(p.type).args[0] ?? ""
        scope.set(p.name, { kind: "query", entity: types.get(entity) ?? entity, stages: [] })
      }
    })
    const before = this.at
    this.at = { method: method.name, path, line: method.bodyLine }
    const result = this.block(readStatements(method.body, method.isShort), scope, depth)
    this.at = before
    return result.value
  }

  private block(statements: Statement[], scope: Scope, depth: number): { value?: Value; returned: boolean } {
    for (const s of statements) {
      const line = this.at.line
      if (s.kind === "return") return { ...this.valued(this.evaluate(s.text.replace(/^return\b/, ""), scope, depth, line + s.line)), returned: true }
      if (s.kind === "throw") return { returned: true }
      if (s.kind === "if") {
        const known = this.truth(s.text, scope)
        this.evaluate(s.text, scope, depth, line + s.line)
        if (known !== null) {
          const result = this.block(known ? s.children : s.otherwise, scope, depth)
          if (result.returned) return result
          continue
        }
        // What a branch does to a query matters afterwards only when the method goes on from there.
        const run = (body: Statement[], when: string) => {
          const own: Scope = new Map(scope)
          const result = this.only(when, () => this.block(body, own, depth))
          return { ...result, own }
        }
        const a = run(s.children, s.text)
        const b = run(s.otherwise, `not (${s.text})`)
        if (a.returned && b.returned) return { ...this.valued(a.value ?? b.value), returned: true }
        for (const [name, value] of [...(b.returned ? [] : b.own), ...(a.returned ? [] : a.own)]) {
          const old = scope.get(name)
          if (value.kind !== "query" || old?.kind !== "query" || value.stages.length > old.stages.length) scope.set(name, value)
        }
        continue
      }
      if (s.kind === "loop") {
        const each = /^(?:var|[\w<>?,\s]+?)\s+(\w+)\s+in\s+([\s\S]+)$/.exec(s.text)
        const list = each ? scope.get(each[2].trim()) : undefined
        if (each && list?.kind === "list") {
          for (const item of list.items) {
            scope.set(each[1], { kind: "text", text: item })
            this.block(s.children, scope, depth)
          }
          continue
        }
        // Nobody says what `includeProperties` holds. One round shows what is done with each.
        const before = this.loop
        if (each) this.evaluate(each[2], scope, depth, line + s.line)
        const sends = this.queries.length
        this.loop = each ? each[2].trim() : s.text
        const result = this.block(s.children, scope, depth)
        this.loop = before
        if (result.returned && this.queries.length > sends) return result
        continue
      }
      if (s.children.length > 0) {
        const result = this.block(s.children, scope, depth)
        if (result.returned) return result
        continue
      }
      this.line(s.text, line + s.line, scope, depth)
    }
    return { returned: false }
  }

  line(text: string, line: number, scope: Scope, depth = 0): void {
    const m = /^(?:(?:var|[\w.<>,?[\]\s()]+?)\s+)?(\w+)\s*(?:\?\?)?=(?![=>])\s*([\s\S]+)$/.exec(text)
    const value = this.evaluate(m ? m[2] : text, scope, depth, line)
    if (!m) return
    if (value) scope.set(m[1], value)
    else if (isPlain(m[2].trim())) scope.set(m[1], { kind: "text", text: fill(m[2].trim(), scope, this.base) })
    else scope.delete(m[1])
  }

  private valued = (value: Value | undefined) => (value ? { value } : {})

  private only<T>(when: string, run: () => T): T {
    this.when.push(when)
    const result = run()
    this.when.pop()
    return result
  }

  /** True or false when what the caller gave decides it, or null. */
  private truth(condition: string, scope: Scope): boolean | null {
    const m = /^(!?)\s*(\w+)\s*(?:(==|!=|is not|is)\s*(null|true|false))?$/.exec(condition.trim())
    const value = m ? scope.get(m[2]) : undefined
    if (!m || value?.kind !== "text") return null
    if (m[4] === "null") {
      const isNull = /^(?:null|default)!?$/.test(value.text)
      if (!isNull && !isLambda(value.text) && !/^\(?new\b/.test(value.text)) return null
      return isNull === (m[3] === "==" || m[3] === "is")
    }
    if (!/^(?:true|false)$/.test(value.text)) return null
    return ((value.text === "true") !== (m[1] === "!")) === (m[4] !== "false")
  }

  /** Reads an expression, and notes every query that it starts. Gives back a query that was only prepared. */
  private evaluate(text: string, scope: Scope, depth: number, line: number): Value | undefined {
    const choice = /^\s*(!?\w+)\s*\?(?![.?[])/.exec(text)
    const known = choice ? this.truth(choice[1], scope) : null
    if (choice && known !== null) {
      const sides = splitTop(text.slice(choice[0].length), " : ")
      const side = sides[known ? 0 : 1]
      if (side) return this.evaluate(side, scope, depth, line)
    }
    const parts = partsOf(text)
    if (parts) {
      const values = parts.map((p) => (p.when ? this.only(p.when, () => this.evaluate(p.text, scope, depth, line)) : this.evaluate(p.text, scope, depth, line)))
      return values.find((v) => v?.kind === "query")
    }
    const masked = blank(text)
    const pattern = /(?<![\w.])(?:(?:this|base)\s*\.\s*)?(\w+)/g
    let best: Extract<Value, { kind: "query" }> | undefined
    for (let m = pattern.exec(masked); m; m = pattern.exec(masked)) {
      const at = m.index + m[0].length
      const here = line + text.slice(0, m.index).split("\n").length - 1
      const value = scope.get(m[1])
      let query: Extract<Value, { kind: "query" }> | undefined
      let calls: Call[] = []
      let end = at
      if (value?.kind === "query") {
        query = value
        ;({ calls, end } = readCalls(text, masked, at))
      } else if (CONTEXT.test(m[1])) {
        const read = readCalls(text, masked, at)
        const [first, ...others] = read.calls
        if (!first || first.name === "Database") continue
        const entity = first.name === "Set" ? readType(first.types[0] ?? "").name : this.base.tableOf(first.name)
        if (!entity) continue
        query = { kind: "query", entity: this.named(entity, scope), stages: [] }
        ;[calls, end] = [others, read.end]
      } else if (depth < DEEPEST && /^\s*(?:<[\w\s,.?]*>)?\s*\(/.test(masked.slice(at))) {
        // Another method of the same repository, which may build the rest of the query.
        const open = masked.indexOf("(", at)
        const close = closing(masked, open)
        const args = splitTop(text.slice(open + 1, close), ",")
        const found = findMethod(this.chain, m[1], args)
        if (!found) continue
        const given = args.map((a): string | Value => {
          const v = scope.get(a)
          return v && v.kind !== "text" ? v : (this.prepared(a, scope, depth, here) ?? fill(a, scope, this.base))
        })
        const result = this.method(found.method, found.info.path, found.types, given, depth + 1)
        const rest = readCalls(text, masked, close + 1)
        if (result?.kind !== "query") {
          pattern.lastIndex = close + 1
          continue
        }
        query = result
        ;({ calls, end } = rest)
      }
      if (!query) continue
      const left = this.follow(query, calls, scope, here)
      if (left && (!best || left.stages.length > best.stages.length)) best = left
      pattern.lastIndex = Math.max(end, at)
    }
    return best
  }

  /** A query written right where a method is called with it. */
  private prepared(text: string, scope: Scope, depth: number, line: number): Value | undefined {
    if (isLambda(text) || !/\bcontext\b|\w\./i.test(text)) return undefined
    const before = this.queries.length
    const value = this.evaluate(text, scope, depth, line)
    return this.queries.length === before ? value : undefined
  }

  private named(type: string, scope: Scope): string {
    const value = scope.get(`<${type}>`)
    return value?.kind === "text" ? value.text : type
  }

  private follow(query: Extract<Value, { kind: "query" }>, calls: Call[], scope: Scope, line: number): Extract<Value, { kind: "query" }> | undefined {
    const stages = [...query.stages]
    const note = (kind: DbQuery["kind"], end: string) =>
      this.queries.push({
        kind,
        entity: query.entity,
        stages,
        end,
        when: this.when.length > 0 ? this.when.join(" and ") : null,
        loop: this.loop,
        ...this.at,
        line,
      })
    for (const call of calls) {
      if (call.args === null) return undefined
      const args = call.args.map((a) => fill(a, scope, this.base))
      if (NOTHING.test(call.name)) continue
      if (/^Find(?:Async)?$/.test(call.name)) {
        stages.push({ op: "Where", args: [`x => x.Id == ${args[0] ?? "id"}`] })
        note("read", call.name)
        return undefined
      }
      if (TRACKS.test(call.name)) {
        stages.push({ op: call.name, args })
        note("track", call.name)
        return undefined
      }
      if (ENDS.test(call.name) || (call.name.endsWith("Async") && !/^Include/.test(call.name))) {
        const filter = FILTERS.test(call.name) ? args.find((a) => isLambda(a) || (/^\w+$/.test(a) && !/token|^ct$|^default$/i.test(a))) : undefined
        if (filter) stages.push({ op: "Where", args: [filter] })
        note("read", call.name)
        return undefined
      }
      stages.push({ op: call.name, args })
    }
    return { kind: "query", entity: query.entity, stages }
  }
}
