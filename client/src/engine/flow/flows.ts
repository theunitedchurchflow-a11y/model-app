import { factsOf, judge, keyOf, type Facts, type Finding, type Fix } from "./advice"
import { findMethod, type CodeBase } from "./codeBase"
import { blank, readCalls, readStatements, readType, type ClassInfo, type Method, type Statement } from "./csharp"
import { lineReader, partsOf, queriesOf, type DbQuery } from "./queries"
import { awaited, withRealCode, withToken, type Around } from "./fixes"
import { toSql } from "./sql"
import { queryWords, spoken, split, testWords, valueWords } from "./words"

/** Follows one request from the app to the database and back, through the classes that handle it. */

export const LANES = ["app", "controller", "mediator", "validator", "handler", "repository", "database"] as const
export type Lane = (typeof LANES)[number]

/** A query with what there is to show about it. */
export interface Asked extends DbQuery {
  say: string
  sql: string
  facts: Facts
  findings: Finding[]
}

export interface Step {
  id: number
  kind: "send" | "check" | "read" | "track" | "save" | "stop" | "memory" | "service" | "answer"
  from: Lane
  to: Lane
  say: string
  code: string
  path: string
  line: number
  /** The condition, or the loop, that it is in. */
  inside: { kind: "when" | "each"; text: string }[]
  queries: Asked[]
  /** `OperationsUnitRepository.AnyAsync`, and its own text. */
  repository?: { name: string; method: string; code: string; path: string; line: number }
  /** The answer that is given when the request stops here. */
  status?: string
  findings: Finding[]
}

export interface Endpoint {
  verb: string
  route: string
  controller: string
  code: string
  path: string
  line: number
  /** Who may use it, when that is written there. */
  access: string | null
}

export interface Flow {
  id: string
  /** `Update operations unit`. */
  title: string
  request: string
  /** A command changes something. A query only reads. */
  kind: "command" | "query"
  feature: string
  returns: string
  fields: { name: string; type: string }[]
  endpoint: Endpoint | null
  steps: Step[]
  /** About the request as a whole. */
  findings: Finding[]
  /** Models that it reads or changes. */
  entities: string[]
}

export interface RepositoryMethod {
  id: string
  repository: string
  method: string
  entity: string
  code: string
  path: string
  line: number
  queries: Asked[]
  usedBy: string[]
  findings: Finding[]
}

const STATUS: Record<string, string> = {
  BadRequest: "400 Bad request",
  Unauthorized: "401 Not signed in",
  Forbidden: "403 Not allowed",
  NotFound: "404 Not found",
  Conflict: "409 Already there",
  InternalServerError: "500 Something broke",
}
const statusOf = (code: string): string => {
  const named = /\b(?:StatusCodes?\.(?:Status\d+)?|HttpStatusCode\.)(\w+)|\b(BadRequest|NotFound|Unauthorized|Forbid|Conflict)(?:Exception|Response)?\b/.exec(
    code,
  )
  const name = named?.[1] ?? named?.[2]?.replace("Forbid", "Forbidden")
  return name ? (STATUS[name] ?? split(name)) : "An error"
}

const isHandler = (c: ClassInfo) => c.bases.find((b) => /^(?:IRequestHandler|ICommandHandler|IQueryHandler)$/.test(b.name))
const UNIT = /^I?UnitOfWork$/
const CONTEXT = /DbContext$/
const REPOSITORY = /Repository(?:<|$)/

/** What a class was given, by the names it uses for them. */
function givenTo(c: ClassInfo): Map<string, string> {
  return new Map([...c.properties, ...c.inject].map((p) => [p.name, p.type]))
}

interface Reached {
  kind: "query" | "save" | "transaction" | "service"
  queries: DbQuery[]
  repository?: Step["repository"]
  words?: string
  when: string | null
}

/** `a || await b` out of `var x = a || await b`. */
const valueOf = (text: string): string => text.replace(/^(?:return\s+|(?:(?:var|[\w.<>,?[\]\s]+?)\s+)?[\w.]+\s*=(?![=>])\s*)/, "")

export class FlowReader {
  readonly base: CodeBase
  private readonly endpoints = new Map<string, Endpoint>()
  private readonly validators = new Map<string, ClassInfo>()
  private readonly reached = new Map<ClassInfo, Map<string, Reached[]>>()

  constructor(base: CodeBase) {
    this.base = base
    for (const c of base.classes) {
      const checks = c.bases.find((b) => b.name === "AbstractValidator")
      if (checks?.args[0]) this.validators.set(readType(checks.args[0]).name, c)
      if (/Controller$/.test(c.name)) this.readController(c)
    }
  }

  asked = (q: DbQuery, readsOnly: boolean, around: Omit<Around, "base" | "query"> = {}): Asked => ({
    ...q,
    say: queryWords(q),
    sql: q.kind === "read" ? toSql(q, this.base) : "",
    facts: factsOf(q, this.base).facts,
    findings: this.advise(q, readsOnly, around),
  })

  private advise(query: DbQuery, readsOnly: boolean, around: Omit<Around, "base" | "query">): Finding[] {
    const all = judge(query, this.base, readsOnly).map((f) => withRealCode(f, { ...around, base: this.base, query }, readsOnly))
    // Asking for a few columns ends the tracking too, so both at once would be one change too many.
    return all.some((f) => f.id === "whole" && f.better?.[0].path) ? all.filter((f) => f.id !== "tracked") : all
  }

  flows(): Flow[] {
    return this.base.classes.flatMap((c) => {
      const role = isHandler(c)
      const handle = c.methods.find((m) => m.name === "Handle" || m.name === "HandleAsync")
      return role?.args[0] && handle ? [this.flow(c, readType(role.args[0]).name, role.args[1] ?? "", role.name, handle)] : []
    })
  }

  /** Every way that the repositories are used, with the filters that the handlers give. */
  repositories(flows: Flow[]): RepositoryMethod[] {
    const all = new Map<string, RepositoryMethod>()
    const add = (r: NonNullable<Step["repository"]>, queries: Asked[], findings: Finding[], flow: string | null) => {
      const id = `${r.name}.${r.method}`
      const entry = all.get(id) ?? { ...r, id, repository: r.name, entity: queries[0]?.entity ?? "", queries: [], usedBy: [], findings: [] }
      if (entry.queries.length === 0) entry.queries = queries
      if (flow && !entry.usedBy.includes(flow)) entry.usedBy.push(flow)
      const fresh = findings.filter((f) => !entry.findings.some((o) => o.id === f.id && o.title === f.title))
      // The query that is shown is the one that there is something to say about.
      if (fresh.length > 0 && entry.findings.length === 0) entry.queries = queries
      entry.findings = [...entry.findings, ...fresh]
      all.set(id, entry)
    }
    for (const f of flows) for (const s of f.steps) if (s.repository && s.queries.some((q) => q.kind === "read")) add(s.repository, s.queries, s.findings, f.id)
    for (const c of this.base.classes) {
      if (!/Repository$/.test(c.name) || c.kind === "interface" || c.generics.length > 0) continue
      for (const m of c.methods) {
        if (all.has(`${c.name}.${m.name}`) || /\bprivate\b|\bprotected\b/.test(m.signature)) continue
        const { queries } = queriesOf(this.base, this.base.lineage({ name: c.name, args: [] }), { name: m.name, args: m.params.map((p) => p.name) })
        if (!queries.some((q) => q.kind === "read")) continue
        const place = { name: c.name, method: m.name, code: m.code, path: c.path, line: m.line }
        const asked = queries.map((q) => this.asked(q, false, { repository: place }))
        add(place, asked, unique(asked.flatMap((q) => q.findings)), null)
      }
    }
    return [...all.values()].sort((a, b) => a.repository.localeCompare(b.repository) || a.method.localeCompare(b.method))
  }

  private readController(c: ClassInfo): void {
    const chain = this.base.lineage({ name: c.name, args: [] })
    const route = (text: string) => /\[Route\(\s*"([^"]*)"/.exec(text)?.[1]
    const root = (chain.map(({ info }) => route(info.attributes)).find((r) => r !== undefined) ?? "").replace(
      /\[controller\]/i,
      c.name.replace(/Controller$/, ""),
    )
    const everywhere = /\[Authorize(?:\(([^)]*)\))?/.exec(c.attributes)
    for (const m of c.methods) {
      const verb = /\[Http(Get|Post|Put|Patch|Delete)(?:\(\s*"([^"]*)"[^)]*\))?/.exec(m.attributes)
      if (!verb) continue
      for (const sent of m.body.matchAll(/\bSend(?:Async)?\(\s*(?:new\s+(\w+)|(\w+))/g)) {
        const local = sent[2] ? new RegExp(`\\b${sent[2]}\\s*=\\s*new\\s+(\\w+)`).exec(m.body)?.[1] : undefined
        const typed = sent[2] ? new RegExp(`\\b(\\w+)\\s+${sent[2]}\\s*=`).exec(m.body)?.[1] : undefined
        const name = sent[1] ?? local ?? (typed && typed !== "var" ? typed : undefined) ?? m.params.find((p) => p.name === sent[2])?.type
        if (!name || this.endpoints.has(name)) continue
        const own = verb[2] ?? route(m.attributes)
        const limits = /\[Authorize(?:\(([^)]*)\))?/.exec(m.attributes) ?? (/\[AllowAnonymous/.test(m.attributes) ? null : everywhere)
        this.endpoints.set(name, {
          verb: verb[1].toUpperCase(),
          route: `/${[root, own].filter(Boolean).join("/").replace(/^\/+/, "")}`,
          controller: c.name,
          code: m.code,
          path: c.path,
          line: m.line,
          access: limits ? (limits[1]?.replace(/^\s*(?:Roles|Policy)\s*=\s*/, "").replace(/\bRoles\.|"/g, "") ?? "signed in") : null,
        })
      }
    }
  }

  private flow(c: ClassInfo, request: string, returns: string, role: string, handle: Method): Flow {
    const kind = role === "IQueryHandler" || (role !== "ICommandHandler" && /Query$|\/Queries\//.test(`${c.path} ${request}`)) ? "query" : "command"
    const endpoint = this.endpoints.get(request) ?? null
    const info = this.base.byName(request)
    const validator = this.validators.get(request)
    const steps: Step[] = []
    const add = (s: Omit<Step, "id" | "queries" | "findings" | "inside"> & Partial<Step>) =>
      steps.push({ queries: [], findings: [], inside: [], ...s, id: steps.length })
    const fields = info?.properties.map(({ name, type }) => ({ name, type })) ?? []

    if (endpoint)
      add({
        kind: "send",
        from: "app",
        to: "controller",
        say: `The app sends ${endpoint.verb} ${endpoint.route}. ASP.NET picks ${endpoint.controller}, because its route matches.`,
        code: endpoint.code,
        path: endpoint.path,
        line: endpoint.line,
      })
    add({
      kind: "send",
      from: endpoint ? "controller" : "app",
      to: "mediator",
      say: endpoint
        ? `The controller does no work itself. It hands ${request} to MediatR.`
        : `Another part of the app sends ${request} to MediatR. No controller does.`,
      code: info ? `${info.header}\n{\n${fields.map((f) => `    public ${f.type} ${f.name} { get; set; }`).join("\n")}\n}` : request,
      path: info?.path ?? c.path,
      line: info?.line ?? 1,
    })
    add({
      kind: "send",
      from: "mediator",
      to: "handler",
      say: `MediatR looks for the one class that says it handles ${request}, and calls its Handle method.`,
      code: c.header,
      path: c.path,
      line: c.line,
    })

    const walker = new Walker(this, c, add, kind === "query", validator)
    walker.walk(readStatements(handle.body, handle.isShort), handle, [], 0)
    const title = split(request.replace(/(?:Command|Query|Request)$/, "")).toLowerCase()
    const folder =
      /\/Features\/([^/]+)/i.exec(c.path)?.[1] ??
      c.path
        .split("/")
        .slice(0, -1)
        .findLast((p) => !/^(?:Commands|Queries|Handlers)$/i.test(p) && !request.startsWith(p)) ??
      ""
    return {
      id: c.name,
      title: title[0].toUpperCase() + title.slice(1),
      request,
      kind,
      feature: split(folder) || "Other",
      returns,
      fields,
      endpoint,
      steps,
      findings: wholeFindings(steps),
      entities: [...new Set(steps.flatMap((s) => s.queries.map((q) => q.entity)))],
    }
  }

  readonly validatorCode = (c: ClassInfo): string => [c.header, "{", [c.setup, ...c.methods.map((m) => m.code)].filter(Boolean).join("\n\n"), "}"].join("\n")

  /** What the parts of a line lead to: a repository, saving, or a class that does something itself. */
  reach(text: string, owner: ClassInfo, depth: number): Reached[] {
    if (!text.includes(".")) return []
    const own = this.reached.get(owner) ?? new Map<string, Reached[]>()
    this.reached.set(owner, own)
    const key = `${depth} ${text}`
    const all = own.get(key) ?? this.look(text, owner, depth)
    own.set(key, all)
    return all
  }

  private look(text: string, owner: ClassInfo, depth: number): Reached[] {
    const parts = partsOf(valueOf(text))
    if (parts)
      return parts.flatMap((p) => this.reach(p.text, owner, depth).map((r) => ({ ...r, when: [p.when, r.when].filter(Boolean).join(" and ") || null })))
    const given = givenTo(owner)
    const masked = blank(text)
    const all: Reached[] = []
    for (const m of masked.matchAll(/(?<![\w.])(?:this\.)?(\w+)(?=\s*\.)/g)) {
      const type = given.get(m[1])
      if (!type || CONTEXT.test(type)) continue
      const { calls } = readCalls(text, masked, m.index + m[0].length)
      const isUnit = UNIT.test(type)
      const [first, second] = calls
      if (!first) continue
      if (isUnit && first.args !== null) {
        const isSave = /^(?:SaveChanges|Save|Commit|Complete)(?:Async)?$/.test(first.name)
        all.push({ kind: isSave ? "save" : "transaction", queries: [], when: null, words: spoken(first.name.replace(/Async$/, "")) })
        continue
      }
      const [holder, call] = isUnit ? [this.typeIn(type, first.name), second] : [type, first]
      if (!holder || !call || call.args === null) continue
      const target = readType(holder)
      const info = this.base.behind(target.name) ?? this.base.byName(target.name)
      if (!info || info.kind === "interface") {
        if (!isUnit && !/^(?:IValidator|ILogger|IMapper)$/.test(target.name))
          all.push({
            kind: "service",
            queries: [],
            when: null,
            words: `${spoken(target.name.replace(/^I(?=[A-Z])/, ""))}: ${spoken(call.name.replace(/Async$/, ""))}`,
          })
        continue
      }
      if (isUnit || REPOSITORY.test(target.name)) {
        const chain = this.base.lineage({ name: info.name, args: info.generics.length > 0 ? target.args : [] })
        const { queries, found } = queriesOf(this.base, chain, { name: call.name, args: call.args })
        if (found)
          all.push({
            kind: "query",
            queries,
            when: null,
            repository: { name: info.name, method: call.name, code: found.method.code, path: found.info.path, line: found.method.line },
          })
        continue
      }
      // Another class of the project. It may ask the database too.
      const found = depth < 2 ? findMethod(this.base.lineage({ name: info.name, args: [] }), call.name, call.args) : undefined
      const inside = found ? this.linesOf(readStatements(found.method.body, found.method.isShort)).flatMap((l) => this.reach(l, found.info, depth + 1)) : []
      all.push({
        kind: "service",
        queries: inside.flatMap((r) => r.queries.filter((q) => q.kind === "read")),
        when: null,
        words: `${spoken(info.name.replace(/Service$/, " service"))}: ${spoken(call.name.replace(/Async$/, ""))}`,
        ...(found ? { repository: { name: info.name, method: call.name, code: found.method.code, path: found.info.path, line: found.method.line } } : {}),
      })
    }
    return all
  }

  private linesOf = (all: Statement[]): string[] => all.flatMap((s) => [s.text, ...this.linesOf(s.children), ...this.linesOf(s.otherwise)]).filter(Boolean)

  private typeIn(unit: string, property: string): string | undefined {
    const info = this.base.behind(unit) ?? this.base.byName(unit)
    return info?.properties.find((p) => p.name === property)?.type ?? this.base.byName(unit)?.properties.find((p) => p.name === property)?.type
  }
}

const unique = (findings: Finding[]): Finding[] => findings.filter((f, i) => findings.findIndex((o) => keyOf(o) === keyOf(f)) === i)

type Add = (s: Omit<Step, "id" | "queries" | "findings" | "inside"> & Partial<Step>) => void

/** Turns the statements of a handler into steps. */
class Walker {
  private readonly reader: FlowReader
  private readonly owner: ClassInfo
  private readonly add: Add
  private readonly readsOnly: boolean
  private readonly validator: ClassInfo | undefined
  private readonly direct: ((text: string, line: number) => DbQuery[]) | null
  private readonly seen = new Set<string>()
  /** All code of the handler. */
  private readonly handler: string
  /** How often an answer was given, and whether the caller hands on what the current method returns. */
  private answers = 0
  private isPassedOn = false
  /** Lines that only work in memory. They become one step. */
  private waiting: { text: string; line: number; inside: Step["inside"] }[] = []

  constructor(reader: FlowReader, owner: ClassInfo, add: Add, readsOnly: boolean, validator: ClassInfo | undefined) {
    this.reader = reader
    this.owner = owner
    this.add = add
    this.readsOnly = readsOnly
    this.validator = validator
    this.handler = owner.methods.map((m) => m.code).join("\n")
    const isDirect = [...givenTo(owner).values()].some((t) => CONTEXT.test(t))
    this.direct = isDirect ? lineReader(reader.base, reader.base.lineage({ name: owner.name, args: [] })) : null
  }

  walk(statements: Statement[], method: Method, inside: Step["inside"], depth: number): void {
    for (const s of statements) {
      const line = method.bodyLine + s.line
      const at = { path: this.owner.path, line, inside }
      if (s.kind === "if" || s.kind === "loop") {
        const [only] = s.children
        const isStop = s.kind === "if" && s.otherwise.length === 0 && s.children.length === 1 && (only.kind === "return" || only.kind === "throw")
        if (s.kind === "loop" || !isStop) this.reachIn(s.text, at, depth)
        if (isStop && !this.hasWork([only])) {
          this.reachIn(s.text, at, depth)
          this.flush()
          const code = `if (${s.text})\n    ${only.text.replace(/\n/g, "\n    ")};`
          const isError = only.kind === "throw" || /fail|error|badrequest|notfound|forbid|unauthor|conflict/i.test(only.text)
          this.add({
            ...at,
            kind: isError ? "stop" : "answer",
            from: "handler",
            to: "app",
            say: `${isError ? "Stop here" : "Answer right away"} when ${testWords(s.text)}.`,
            code,
            ...(isError ? { status: statusOf(only.text) } : {}),
          })
          continue
        }
        if (!this.hasWork([...s.children, ...s.otherwise])) {
          const head = s.kind === "loop" ? `foreach (${s.text})` : `if (${s.text})`
          this.waiting.push({
            text: `${head}\n{\n${codeOf(s.children)}\n}${s.otherwise.length > 0 ? `\nelse\n{\n${codeOf(s.otherwise)}\n}` : ""}`,
            line,
            inside,
          })
          continue
        }
        this.flush()
        const each = /\bin\s+([\s\S]+)$/.exec(s.text)?.[1]
        const here = { kind: s.kind === "loop" ? ("each" as const) : ("when" as const), text: s.kind === "loop" ? (each ?? s.text).trim() : s.text }
        this.walk(s.children, method, [...inside, here], depth)
        this.flush()
        if (s.otherwise.length > 0) this.walk(s.otherwise, method, [...inside, { kind: "when", text: `not (${s.text})` }], depth)
        this.flush()
        continue
      }
      if (s.children.length > 0) {
        this.walk(s.children, method, inside, depth)
        continue
      }
      this.plain(s, at, depth)
    }
    if (depth === 0) this.flush()
  }

  private plain(s: Statement, at: Pick<Step, "path" | "line" | "inside">, depth: number): void {
    if (/validator\w*\.Validate(?:Async|AndThrow\w*)?\(/i.test(s.text)) {
      this.flush()
      const v = this.validator
      const rules = v ? (this.reader.validatorCode(v).match(/\bRuleFor(?:Each)?\(/g)?.length ?? 0) : 0
      this.add({
        ...at,
        kind: "check",
        from: "handler",
        to: "validator",
        say: `Check that the request is filled in correctly${rules > 0 ? `: ${rules} ${rules === 1 ? "rule" : "rules"}` : ""}. The database is not needed for this.`,
        code: v ? `${s.text};\n\n// ${v.name}\n${this.reader.validatorCode(v)}` : `${s.text};`,
      })
      return
    }
    const before = this.answers
    const wasPassedOn = this.isPassedOn
    const isAnswer = s.kind === "return" && (depth === 0 || wasPassedOn)
    this.isPassedOn = isAnswer
    const did = this.reachIn(s.text, at, depth, `${s.text};`)
    this.isPassedOn = wasPassedOn
    if (isAnswer) {
      this.flush()
      // A return that has both is the end of a request that worked, unless saving failed.
      const isError = !WORKED.test(s.text) && /fail|badrequest|notfound|forbid|unauthor/i.test(s.text)
      // When the methods that it calls have answered already, there is nothing to add.
      if (this.answers === before && (!did || !/^return\s+await\b/.test(s.text))) {
        this.answers++
        this.add({
          ...at,
          kind: isError ? "stop" : "answer",
          from: "handler",
          to: "app",
          say: isError ? "Stop here with an error." : answerWords(s.text),
          code: `${s.text};`,
          ...(isError ? { status: statusOf(s.text) } : {}),
        })
      }
      return
    }
    if (!did) this.waiting.push({ text: `${s.text};`, line: at.line, inside: at.inside })
  }

  /** Adds a step for each thing that a line asks of another class. False when it does everything in memory. */
  private reachIn(text: string, at: Pick<Step, "path" | "line" | "inside">, depth: number, code = text): boolean {
    const reached = this.reader.reach(text, this.owner, 0)
    const own = this.direct?.(text, at.line) ?? []
    if (own.length > 0) reached.push({ kind: "query", queries: own, when: null })
    const loop = at.inside.findLast((i) => i.kind === "each")
    for (const r of reached) {
      this.flush()
      const inside = r.when ? [...at.inside, { kind: "when" as const, text: r.when }] : at.inside
      const queries = r.queries.map((q) => (loop ? { ...q, loop: loop.text } : q))
      const main = mainQueries(queries)
      const asked = queries.map((q) =>
        this.reader.asked(q, this.readsOnly && r.kind !== "service", {
          from: { code, path: at.path, line: at.line },
          handler: this.handler,
          repository: r.repository,
        }),
      )
      const base = { ...at, inside, code, queries: asked, ...(r.repository ? { repository: r.repository } : {}) }
      if (r.kind === "save")
        this.add({
          ...base,
          kind: "save",
          from: "handler",
          to: "database",
          say: "Now send everything that was noted to the database, in one go. Either all of it is saved, or nothing.",
          findings: loop
            ? [
                {
                  id: "save-loop",
                  level: "slow",
                  title: "Saves again for every item",
                  why: "Each round of the loop waits for the database. Entity Framework collects changes by itself, so one save after the loop does all of it in a single trip.",
                  better: [
                    {
                      before: "foreach (…)\n{\n    …\n    await unitOfWork.SaveChangesAsync();\n}",
                      after: "foreach (…)\n{\n    …\n}\nawait unitOfWork.SaveChangesAsync();",
                    },
                  ],
                },
              ]
            : [],
        })
      else if (r.kind === "transaction")
        this.add({
          ...base,
          kind: "save",
          from: "handler",
          to: "database",
          say: `Tell the database to ${r.words}: from the start to the end of a transaction, all steps count as one.`,
        })
      else if (r.kind === "service")
        this.add({
          ...base,
          kind: "service",
          from: "handler",
          to: queries.length > 0 ? "database" : "handler",
          say: `${/\b(?:audit|logger|log)\b/.test(r.words ?? "") ? "Write down what happened, so that it can be looked up later" : `Ask the ${r.words}`}.${queries.length > 0 ? ` It asks the database ${main.length === 1 ? "once" : `${main.length} times`}.` : ""}`,
          findings: unique(asked.flatMap((q) => q.findings)).filter((f) => f.level !== "tip"),
        })
      else {
        const tracks = queries.length > 0 && queries.every((q) => q.kind === "track")
        const isRead = queries.some((q) => q.kind === "read")
        this.add({
          ...base,
          kind: tracks || !isRead ? "track" : "read",
          from: "handler",
          to: isRead ? "database" : "repository",
          say: main[0] ? main.map(queryWords).slice(0, 2).join(" ") : `Call ${r.repository?.method ?? "the repository"}.`,
          findings: unique(asked.flatMap((q) => q.findings)),
        })
      }
    }
    const helped = this.helpers(text, at, depth)
    return reached.length > 0 || helped
  }

  /** A method of the handler itself. What it does is shown where it is called. */
  private helpers(text: string, at: Pick<Step, "inside">, depth: number): boolean {
    if (depth > 2) return false
    let did = false
    // With `x switch { A => await One(), B => await Two() }` only one of them runs.
    for (const part of partsOf(valueOf(text)) ?? [{ when: "", text }]) {
      const inside = part.when ? [...at.inside, { kind: "when" as const, text: part.when }] : at.inside
      for (const m of blank(part.text).matchAll(/(?<![\w.])(?:this\.)?(\w+)\s*\(/g)) {
        const method = this.owner.methods.find((x) => x.name === m[1] && x.body !== "")
        if (!method || this.seen.has(method.name) || method.name === "Handle") continue
        const statements = readStatements(method.body, method.isShort)
        if (!this.hasWork(statements)) continue
        this.flush()
        this.seen.add(method.name)
        this.walk(statements, method, inside, depth + 1)
        this.flush()
        did = true
      }
    }
    return did
  }

  /** Whether anything in there leaves the handler. */
  private hasWork(all: Statement[]): boolean {
    return all.some((s) => {
      if (this.reader.reach(s.text, this.owner, 2).length > 0) return true
      if (this.direct && /\b_?\w*context\s*\./i.test(blank(s.text))) return true
      if (
        [...blank(s.text).matchAll(/(?<![\w.])(\w+)\s*\(/g)].some(
          (m) =>
            !this.seen.has(m[1]) && this.owner.methods.some((x) => x.name === m[1] && x.name !== "Handle" && /unitOfWork|Repository|context/i.test(x.body)),
        )
      )
        return true
      return this.hasWork(s.children) || this.hasWork(s.otherwise)
    })
  }

  private flush(): void {
    const all = this.waiting
    if (all.length === 0) return
    this.waiting = []
    this.add({
      kind: "memory",
      from: "handler",
      to: "handler",
      path: this.owner.path,
      line: all[0].line,
      inside: all[0].inside,
      say: memoryWords(all.map((w) => w.text)),
      code: all.map((w) => w.text).join("\n"),
    })
  }
}

const codeOf = (all: Statement[]): string =>
  all
    .map((s) =>
      s.kind === "if" ? `if (${s.text})\n{\n${codeOf(s.children)}\n}` : s.kind === "loop" ? `foreach (${s.text})\n{\n${codeOf(s.children)}\n}` : `${s.text};`,
    )
    .join("\n")
    .split("\n")
    .map((l) => `    ${l}`)
    .join("\n")

function memoryWords(lines: string[]): string {
  const sets = lines.flatMap((l) => /^(\w+)\.(\w+)\s*=(?!=)/.exec(l) ?? [])
  const names = lines.flatMap((l) => /^(?:var|[A-Z][\w<>,?.[\]\s()]*?)\s+(\w+)\s*=(?!=)/.exec(l)?.[1] ?? [])
  const parts: string[] = []
  if (lines.some((l) => /\bauditTrail\w*\.|\blogger\w*\./i.test(l))) parts.push("write down what happens, for the log")
  if (names.length > 0) parts.push(`work out ${names.slice(0, 3).map(spoken).join(", ")}${names.length > 3 ? " and more" : ""}`)
  if (sets.length > 0) parts.push(`fill in ${sets.length / 3} ${sets.length === 3 ? "value" : "values"} on ${valueWords(sets[1])}`)
  const text = parts.length > 0 ? parts.join(", and ") : "Do some work"
  return `${text[0].toUpperCase()}${text.slice(1)}. This happens in memory, so the database is not involved.`
}

const WORKED = /Success|Created|\bOk\(/
const answerWords = (code: string): string => {
  if (!WORKED.test(code)) return "Send this back to the app as the answer."
  return /Fail/.test(code)
    ? "Send the answer back to the app: it worked, or an error when saving failed."
    : "Everything worked. Send the answer back to the app."
}

/** Queries that are asked whatever happens. When every one depends on something, the first stands for them. */
export function mainQueries<T extends DbQuery>(queries: T[]): T[] {
  const always = queries.filter((q) => !q.when)
  return always.length > 0 ? always : queries.slice(0, 1)
}

/** What a filter by key looks for, such as `Department` with `request.DepartmentId`. */
const rowOf = (q: DbQuery): string | null => {
  const filter = q.stages.find((s) => s.op === "Where")?.args[0]?.replace(/!/g, "")
  const m = filter ? /=>\s*\w+\.Id(?:\s*==\s*([\w.]+)|\.Equals\(([\w.]+)\))\s*$/.exec(filter) : null
  return m ? `${q.entity} ${m[1] ?? m[2]}` : null
}

const conditionsOf = (s: Step) => s.inside.filter((i) => i.kind === "when").map((i) => i.text)

/** Whether two steps can never happen in the same request: the two sides of a choice. */
function neverBoth(a: Step, b: Step): boolean {
  const arm = (text: string) => /^([\w.]+) is (.+)$/.exec(text)
  return conditionsOf(a).some((x) =>
    conditionsOf(b).some((y) => {
      const [p, q] = [arm(x), arm(y)]
      return x === `not (${y})` || y === `not (${x})` || (p !== null && q !== null && p[1] === q[1] && p[2] !== q[2])
    }),
  )
}

/** A change of a step. Null when there is nothing to change. */
const at = (step: Step, before: string, after: string | null): Fix | null =>
  after === null || after === before ? null : { before, after, path: step.path, line: step.line }

const twiceIdea = (calls: string[]): Fix => {
  const kept = calls.find((c) => !/\.Any(?:Async)?$/.test(c)) ?? calls[0]
  const isRow = kept !== calls[0] || !/\.Any(?:Async)?$/.test(kept)
  return {
    before: calls.map((c) => `await ${c}(…)`).join("\n"),
    after: isRow
      ? `var found = await ${kept}(…);\nif (found is null)\n    return …; // it does not exist`
      : `var exists = await ${kept}(…); // once, and use it again`,
  }
}

/** The row was loaded, and its absence noticed. Asking later whether it exists adds nothing. */
function needlessFix(all: Step[], steps: Step[]): Fix | null {
  const [first, last] = [all[0], all[all.length - 1]]
  const name = (s: Step) => /^(?:var|[\w.<>?]+)\s+(\w+)\s*=/.exec(s.code)?.[1]
  const [row, exists] = [name(first), name(last)]
  const stop = steps[last.id + 1]
  if (all.length !== 2 || !row || !exists || first.repository?.method === "AnyAsync" || last.repository?.method !== "AnyAsync") return null
  const noticed = steps.find((s) => s.id > first.id && s.id < last.id && s.kind === "stop" && new RegExp(`\\b${row}\\s*(?:==|is)\\s*null`).test(s.code))
  if (!noticed || stop?.kind !== "stop" || !new RegExp(`^if \\(!${exists}\\)`).test(stop.code)) return null
  return {
    before: `${last.code}\n${stop.code}`,
    after: "",
    path: last.path,
    line: last.line,
    note: `Take these lines out. Step ${noticed.id + 1} has already stopped when it was not there.`,
  }
}

/** First `AnyAsync` and later the row itself: the later question alone tells both. */
function onceFix(all: Step[], steps: Step[]): Fix | null {
  const [first, last] = [all[0], all[all.length - 1]]
  const name = (s: Step) => /^(?:var|[\w.<>?]+)\s+(\w+)\s*=/.exec(s.code)?.[1]
  const [exists, value] = [name(first), name(last)]
  const stop = steps[first.id + 1]
  if (all.length !== 2 || !exists || !value || first.repository?.method !== "AnyAsync" || last.repository?.method === "AnyAsync" || stop?.kind !== "stop")
    return null
  const test = new RegExp(`!${exists}\\b`)

  if (!test.test(stop.code)) return null
  const next = steps[last.id + 1]
  const isGuard = next?.kind === "stop" && new RegExp(`\\b${value}\\b`).test(next.code)
  return {
    before: [first.code, stop.code, "…", last.code, ...(isGuard ? [next.code] : [])].join("\n"),
    after: [last.code, stop.code.replace(test, `${value} is null`)].join("\n"),
    path: first.path,
    line: first.line,
  }
}

function wholeFindings(steps: Step[]): Finding[] {
  const found: Finding[] = []
  const reads = steps.filter((s) => s.kind === "read")
  const keys = new Map<string, Step[]>()
  for (const s of reads)
    for (const q of mainQueries(s.queries)) {
      const key = rowOf(q)
      if (key) keys.set(key, [...(keys.get(key) ?? []), s])
    }
  for (const [key, asked] of keys) {
    const all = asked.filter((s, i) => asked.slice(0, i).every((o) => !neverBoth(o, s)))
    if (all.length < 2) continue
    const [entity, value] = key.split(" ")
    const calls = all.map((s) => `${s.repository?.name ?? entity}.${s.repository?.method ?? "…"}`)
    found.push({
      id: "twice",
      level: "watch",
      title: `Asks for the same ${entity} ${all.length} times`,
      why: `Steps ${all.map((s) => s.id + 1).join(" and ")} both look up the ${entity} with ${valueWords(value)}. One of them is enough: what comes back tells whether it exists, and gives the values too.`,
      better: [onceFix(all, steps) ?? needlessFix(all, steps) ?? twiceIdea(calls)],
    })
  }
  const every = steps.filter((s) => s.kind === "save" && /SaveChanges|Commit|Save/.test(s.code) && !/Transaction/.test(s.code))
  // Only those that surely happen together.
  const saves = every.filter((s) => conditionsOf(s).join() === conditionsOf(every[0]).join())
  if (saves.length > 1 && !steps.some((s) => /BeginTransaction/.test(s.code)))
    found.push({
      id: "saves",
      level: "watch",
      title: `Saves ${saves.length} times`,
      why: "If the second save fails, the first one has already happened, and the data is half done. One save at the end keeps it all or nothing, and saves a trip.",
      better: [at(saves[0], saves.map((s) => s.code).join("\n…\n"), `…\n${saves.at(-1)!.code}`)].flatMap((x) => x ?? []),
      check: "Sometimes the first save is needed to get a number that the database gives out. Then put both inside a transaction.",
    })
  const loaded = reads.filter((s) =>
    s.queries.some((q) => /^(?:Find|First|Single)/.test(q.end) && !q.stages.some((x) => /^(?:AsNoTracking|Select)/.test(x.op))),
  )
  const update = steps.find(
    (s) => s.queries.some((q) => q.kind === "track" && /^Update/.test(q.end)) && loaded.some((l) => l.id < s.id && l.queries[0].entity === s.queries[0].entity),
  )
  if (update)
    found.push({
      id: "update",
      level: "tip",
      title: "Update() is not needed here",
      why: `This ${update.queries[0].entity} was loaded in this same request, so Entity Framework is already watching it. It then saves only the columns that changed. Calling Update() makes it write every column.`,
      better: [{ before: update.code, after: "", path: update.path, line: update.line, note: "Take this line out. Saving stays as it is." }],
      check: "Only when the row was loaded with tracking, which is what happens without AsNoTracking().",
    })
  const blocked = steps.find((s) => /\)\.(?:Result|Wait\(\))/.test(s.code))
  if (blocked)
    found.push({
      id: "blocked",
      level: "slow",
      title: ".Result keeps a worker standing still",
      why: "await lets the server help someone else while the database works. .Result does not: the worker waits and does nothing. With many people at once the server runs out of workers.",
      better: [at(blocked, blocked.code, awaited(blocked.code)) ?? { before: "service.GetAsync(id).Result", after: "await service.GetAsync(id)" }],
    })
  const uncancelled = steps.filter(
    (s) =>
      s !== update && s.queries.length > 0 && s.repository && /cancellationToken/i.test(s.repository.code.split("\n")[0]) && !/cancellationToken/i.test(s.code),
  )
  const tokens = uncancelled.flatMap((s) => at(s, s.code, withToken(s.code, s.repository!.method, s.repository!.code)) ?? [])
  if (uncancelled.length > 0)
    found.push({
      id: "cancel",
      level: "tip",
      title: `${uncancelled.length} ${uncancelled.length === 1 ? "call leaves" : "calls leave"} out the cancellationToken`,
      why: "When someone closes the page, the token tells the database to stop. Without it the query runs to the end for nobody.",
      better:
        tokens.length > 0
          ? tokens
          : [{ before: `${uncancelled[0].repository!.method}(…)`, after: `${uncancelled[0].repository!.method}(…, cancellationToken)` }],
      check: "When the line is in a private method of the handler, give that method a cancellationToken as well, and pass it on.",
    })
  const trips = reads.filter((s) => s.inside.length === 0).reduce((n, s) => n + mainQueries(s.queries).filter((q) => q.kind === "read").length, 0)
  if (trips >= 6)
    found.push({
      id: "trips",
      level: "tip",
      title: `Waits for the database ${trips} times in a row`,
      why: "Each question is quick, but the waits add up. Checks that belong together can often be answered by one query that returns several values.",
      better: [
        {
          before: "var a = await repository.AnyAsync(…);\nvar b = await repository.GetNameById(…);",
          note: `Look at steps ${reads
            .filter((s) => s.inside.length === 0)
            .map((s) => s.id + 1)
            .join(", ")}. Questions about the same table are the easiest to join.`,
          after:
            "var info = await context.Departments\n    .Where(d => d.Id == id)\n    .Select(d => new { d.Name, HasUnits = d.OperationsUnits.Any() })\n    .FirstOrDefaultAsync(cancellationToken);",
        },
      ],
      check: "Do not start them at the same time with Task.WhenAll: one database context can do only one thing at a time, and it would throw an error.",
    })
  return found
}

/** Everything there is to say about a request, the most important first. */
export const findingsOf = (flow: Flow): Finding[] => [...flow.findings, ...flow.steps.flatMap((s) => s.findings)]
