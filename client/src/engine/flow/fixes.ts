import type { Finding, Fix } from "./advice"
import { targetOf, type CodeBase } from "./codeBase"
import { blank, closing, splitTop, type Method } from "./csharp"
import type { DbQuery } from "./queries"

/** Writes a suggestion in the code of the project itself, so that it can be copied into place. */

/** A piece of code, and where it is. */
export interface Place {
  code: string
  path: string
  line: number
}

export interface Around {
  base: CodeBase
  query: DbQuery
  /** The line that asks, in the handler. */
  from?: Place | undefined
  /** The whole handler, to see what it does with the rows. */
  handler?: string | undefined
  /** The repository that is asked. */
  repository?: { name: string; path: string; method: string } | undefined
}

/** The method that holds the query, which may be one that all repositories share. */
function sourceOf({ base, query }: Around): (Place & { method: Method; isShared: boolean }) | null {
  for (const c of base.classes) {
    if (c.path !== query.path) continue
    const method = c.methods.find((m) => m.name === query.method && endAt(query.end).test(m.code))
    if (method) return { code: method.code, path: c.path, line: method.line, method, isShared: c.generics.length > 0 }
  }
  return null
}

const endAt = (end: string) => new RegExp(`\\.${end}(?=\\s*(?:<[^()]*>)?\\()`, "g")

/** Puts links into a query, right before the one that starts it. Null when it is not clear where that is. */
function addLinks(code: string, end: string, links: string[]): string | null {
  const places = [...blank(code).matchAll(endAt(end))].map((m) => m.index)
  // `ToList` may also be about a list in memory, so then there has to be one.
  if (places.length === 0 || (places.length > 1 && !end.endsWith("Async"))) return null
  return places.reduceRight((text, at) => {
    const lead = text.slice(text.lastIndexOf("\n", at) + 1, at)
    return `${text.slice(0, at)}${links.map((l) => l + (lead.trim() === "" ? `\n${lead}` : "")).join("")}${text.slice(at)}`
  }, code)
}

const changed = (place: Place, after: string | null, note?: string): Fix | null =>
  after === null || after === place.code ? null : { before: place.code, after, path: place.path, line: place.line, ...(note ? { note } : {}) }

/** `HasIndex` for these columns. With "or" between them, one index for both would not help. */
const indexLines = (builder: string, columns: string[], isEither: boolean): string =>
  (isEither ? columns.map((c) => [c]) : [columns])
    .map((some) => `${builder}.HasIndex(x => ${some.length === 1 ? `x.${some[0]}` : `new { ${some.map((c) => `x.${c}`).join(", ")} }`});`)
    .join("\n")

/** The line that adds an index, in the class that configures the entity. */
function indexFix(base: CodeBase, entity: string, columns: string[], isEither = false): Fix | null {
  const info = base.entity(entity)
  const isNested = columns[0]?.includes(".")
  const [nav, column] = isNested ? columns[0].split(".") : ["", ""]
  const type = isNested ? info?.properties.get(nav) : undefined
  const other = type ? targetOf(type).name : undefined
  // The column of a related table is indexed there.
  if (other && base.entity(other)?.properties.has("Id")) return indexFix(base, other, [column])
  const config = base.classes.find(
    (c) => /Configuration$/.test(c.name) && c.bases.some((b) => b.args[0] === entity) && c.methods.some((m) => m.name === "Configure"),
  )
  const method = config?.methods.find((m) => m.name === "Configure")
  if (!config || !method) {
    // Without a class of its own, the entity is configured where all tables are.
    const context = base.classes.find((c) => CONTEXT.test(c.name) && c.methods.some((m) => m.name === "OnModelCreating"))
    const all = context?.methods.find((m) => m.name === "OnModelCreating")
    if (!context || !all || isNested) return null
    const model = `${all.params[0]?.name ?? "modelBuilder"}.Entity<${entity}>()`
    return {
      before: "",
      after: indexLines(model, columns, isEither),
      path: context.path,
      line: all.line,
      note: `${entity} has no configuration class, so add this at the end of OnModelCreating. Then make a migration.`,
    }
  }
  const builder = method.params[0]?.name ?? "builder"
  const owns = isNested && new RegExp(`\\bOwnsOne\\(\\s*\\w+\\s*=>\\s*\\w+\\.${nav}\\b`).test(method.code)
  if (isNested && !owns) return null
  return {
    before: "",
    after: isNested ? `${builder}.OwnsOne(x => x.${nav}, owned => owned.HasIndex(o => o.${column}));` : indexLines(builder, columns, isEither),
    path: config.path,
    line: method.line,
    note: "Add this line inside Configure, then make a migration.",
  }
}

const CONTEXT = /DbContext$/
const COMPARES = /\.(?:ToLower|ToUpper)(?:Invariant)?\(\)/g

/** Things that Entity Framework can turn into SQL inside a `Select`. */
const IN_SQL = /^(?:Select|Where|OrderBy|OrderByDescending|ToList|ToArray|First|FirstOrDefault|Any|Count|Sum|Min|Max)$/
const WORDS = new Set(["new", "null", "true", "false", "string", "is", "not", "and", "or"])

/**
 * What the handler makes of the rows, in a form that can run inside the query. Null when it uses something that the database
 * does not have, such as a method of the project.
 */
function shapeOf(handler: string, value: string): { type: string; lambda: string } | null {
  const masked = blank(handler)
  for (const m of masked.matchAll(/\bnew\s+(\w+)\s*\{/g)) {
    const open = m.index + m[0].length - 1
    let body = handler.slice(m.index, closing(masked, open) + 1)
    const before = masked.slice(0, m.index)
    const item =
      new RegExp(`\\b${value}\\s*\\.Select\\(\\s*(\\w+)\\s*=>\\s*$`).exec(before)?.[1] ?? (new RegExp(`=\\s*${value}\\.\\w+`).test(body) ? value : null)
    if (!item || !/(?:Dto|Response|Model|Result)$/i.test(m[1])) continue
    // `[.. list]` is not allowed there, and neither is `?.`
    body = body.replace(/\[\s*\.\.\s*([^[\]]*)\]/g, (_, list: string) => `${list.trim()}.ToList()`).replace(/\?\.(?=Select\()/g, "!.")
    body = body.replace(/\?\.([\w.]+)(\s*\?\?)/g, "!.$1$2")
    const code = blank(body)
    if (code.includes("?.") || code.includes("[")) return null
    if ([...code.matchAll(/(\w+)\s*\(/g)].some((c) => !IN_SQL.test(c[1]))) return null
    const own = new Set([item, ...[...code.matchAll(/(\w+)\s*=>/g)].map((l) => l[1])])
    // Everything that is used has to come from the row itself.
    if ([...code.matchAll(/(?<![\w.])([a-z_]\w*)/g)].some((w) => !own.has(w[1]) && !WORDS.has(w[1]))) return null
    return { type: m[1], lambda: `${item} => ${outdented(body)}` }
  }
  return null
}

/** The lines after the first one, without the space that they all have. */
function outdented(text: string): string {
  const [first, ...rest] = text.split("\n")
  const least = Math.min(...rest.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length))
  return [first, ...rest.map((l) => l.slice(least))].join("\n")
}
const indented = (text: string, by: number): string => text.replace(/\n(?=.)/g, `\n${" ".repeat(by)}`)

/** A method that only this request uses, and the line of the handler that calls it. Nothing else can break by it. */
function ownMethod(
  around: Around,
  source: Source,
  links: string[],
  result: { type: string; name: string; isList: boolean; params?: string[]; args?: string[] },
): Fix[] | null {
  const { base, query, repository, from } = around
  const home = repository && base.byName(repository.name)
  const context = /\b(_?\w*context)\s*\./i.exec(source.code)?.[1]
  const filters = query.stages.filter((s) => s.op === "Where")
  if (!home || home.generics.length > 0 || !context || !from || filters.length > 1) return null
  if (home.methods.some((m) => m.name === result.name)) return null
  const call = from.code.indexOf(`.${repository.method}(`)
  if (call < 0 || !from.code.slice(call).includes("(")) return null
  const end = closing(blank(from.code), call + repository.method.length + 1)
  const filter = filters[0]?.args[0]
  const params = [...(filter ? [`Expression<Func<${query.entity}, bool>> predicate`] : []), ...(result.params ?? []), "CancellationToken cancellationToken"]
  const args = [...(filter ? [filter] : []), ...(result.args ?? []), "cancellationToken"]
  const lines = [
    base.tableOf(base.tableName(query.entity)) === query.entity ? `${context}.${base.tableName(query.entity)}` : `${context}.Set<${query.entity}>()`,
    ".AsNoTracking()",
    ...(filter ? [".Where(predicate)"] : []),
    ...links,
    result.isList ? ".ToListAsync(cancellationToken)" : ".FirstOrDefaultAsync(cancellationToken)",
  ]
  return [
    {
      before: "",
      after: `public async Task<${result.isList ? `List<${result.type}>` : `${result.type}?`}> ${result.name}(${params.join(", ")})\n{\n    return await ${lines.map((l) => indented(l, 8)).join("\n        ")};\n}`,
      path: home.path,
      line: home.line,
      note: `Add this method to ${home.name}, and its first line to the interface. Visual Studio offers the "using" lines that are missing.`,
    },
    {
      before: from.code,
      after: `${from.code.slice(0, call)}.${result.name}(${args.join(", ")})${from.code.slice(end + 1)}`,
      path: from.path,
      line: from.line,
      note: `Then use it in the handler.${hasToken(base, from) ? "" : " The method there has no cancellationToken yet, so pass it on from Handle."}`,
    },
  ]
}

/** Whether the method around a line was given a `cancellationToken`. */
function hasToken(base: CodeBase, place: Place): boolean {
  const around = base.classes
    .filter((c) => c.path === place.path)
    .flatMap((c) => c.methods)
    .filter((m) => m.line <= place.line)
    .sort((a, b) => b.line - a.line)[0]
  return around ? around.params.some((p) => p.name === "cancellationToken") : true
}

const onlyHas = (query: DbQuery, ops: RegExp) => query.stages.every((s) => ops.test(s.op))
const isListed = (query: DbQuery) => /^To/.test(query.end)

/** Only the columns that the handler uses, made inside the query. */
function selectFix(around: Around, source: Source): Fix[] | null {
  const { query, handler = "", from } = around
  const value = /^(?:var|[\w.<>?]+)\s+(\w+)\s*=/.exec(from?.code ?? "")?.[1]
  if (!value || !onlyHas(query, /^(?:Where|Include|ThenInclude|As\w+)$/)) return null
  const shape = shapeOf(handler, value)
  if (!shape) return null
  const fixes = ownMethod(around, source, [`.Select(${shape.lambda})`], {
    type: shape.type,
    name: `Get${shape.type.replace(/^(?:Fetch|Get)(?=[A-Z])/, "")}${isListed(query) ? "s" : ""}Async`,
    isList: isListed(query),
  })
  return (
    fixes && [
      ...fixes.slice(0, 1),
      {
        ...fixes[1],
        note: `${fixes[1].note} ${value} then ${isListed(query) ? "holds" : "is"} ${shape.type} right away, so the code that makes ${isListed(query) ? "them" : "it"} can go.`,
      },
    ]
  )
}

/** Whether a request that changes data uses the same method. It needs the rows to be tracked. */
const isUsedToChange = ({ base, repository }: Around): boolean =>
  !repository ||
  base.classes.some(
    (c) =>
      c.bases.some((b) => /^I(?:Request|Command)Handler$/.test(b.name)) &&
      !/Quer(?:y|ies)/.test(c.name + c.path) &&
      c.methods.some((m) => m.code.includes(`.${repository.method}(`)),
  )

function readFix(around: Around, source: Source): (Fix | null)[] | null {
  const { query } = around
  const isPaged = query.stages.some((s) => s.op === "Take")
  if (isPaged || (!source.isShared && !isUsedToChange(around))) return [changed(source, addLinks(source.code, query.end, [".AsNoTracking()"]))]
  if (!onlyHas(query, /^(?:Where|Include|As\w+)$/)) return null
  const links = query.stages.filter((s) => s.op === "Include").map((s) => `.Include(${s.args.join(", ")})`)
  const fixes = ownMethod(around, source, links, {
    type: query.entity,
    name: `Get${query.entity}${isListed(query) ? "List" : ""}ForReadingAsync`,
    isList: isListed(query),
  })
  return fixes && [{ ...fixes[0], note: `${fixes[0].note} The method that is used now stays as it is, because requests that change data need it.` }, fixes[1]]
}

/** A page instead of every row. */
function pageFix(around: Around, source: Source): (Fix | null)[] | null {
  const { base, query, from } = around
  if (query.when) {
    // The code can work with pages, but the app does not have to ask for one.
    const asked = /\brequest\??\.(\w*(?:Paginat|Paging|Page)\w*)/.exec(from?.code ?? "")?.[1]
    const names = base.byName(asked ?? "")?.properties.map((p) => p.name) ?? []
    const [size, page] = [names.find((n) => /size|limit/i.test(n)), names.find((n) => /^page(?:number|index)?$/i.test(n))]
    if (!from || !asked || !size) return null
    const start = `request.${asked} ??= new ${asked} { ${[...(page ? [`${page} = 1`] : []), `${size} = 50`].join(", ")} };`
    return [changed(from, `${start}\n${from.code}`, "When the app asks for no page, it gets the first one.")]
  }
  const order = query.stages.some((s) => s.op.startsWith("OrderBy")) ? [] : [".OrderBy(x => x.Id)"]
  const links = [...order, ".Skip((page - 1) * pageSize)", ".Take(pageSize)"]
  if (source.isShared) {
    if (!onlyHas(query, /^As\w+$/)) return null
    const fixes = ownMethod(around, source, links, {
      type: query.entity,
      name: `Get${base.tableName(query.entity)}PageAsync`,
      isList: true,
      params: ["int page", "int pageSize"],
      args: ["request.Page", "request.PageSize"],
    })
    return fixes && [fixes[0], { ...fixes[1], note: `${fixes[1].note} Page and PageSize have to be added to the request.` }]
  }
  const after = addLinks(source.code, query.end, links)
  const at = (after?.indexOf(`${query.method}(`) ?? -1) + query.method.length + 1
  if (!after || at <= query.method.length) return null
  const rest = after.slice(at)
  return [
    changed(
      source,
      `${after.slice(0, at)}int page, int pageSize${/^\s*\)/.test(rest) ? "" : ", "}${rest}`,
      "Let the app send the page along, and hand it on from the handler.",
    ),
  ]
}

type Source = NonNullable<ReturnType<typeof sourceOf>>

function real(finding: Finding, around: Around): (Fix | null)[] | null {
  const { base, query, from } = around
  const source = sourceOf(around)
  const columns = finding.columns ?? []
  switch (finding.id) {
    case "lowered": {
      const place = from && COMPARES.test(from.code) ? from : source
      COMPARES.lastIndex = 0
      const missing = columns.filter((c) => !base.entity(query.entity)?.indexed.has(c))
      return place ? [changed(place, place.code.replace(COMPARES, "")), ...missing.map((c) => indexFix(base, query.entity, [c]))] : null
    }
    case "index":
      return [
        indexFix(
          base,
          query.entity,
          columns,
          query.stages.some((s) => (s.op === "Where" ? s.args.some((a) => a.includes("||")) : false)),
        ),
      ]
    case "inside": {
      const at = new RegExp(`(\\.(?:${columns.map((c) => c.split(".").at(-1)).join("|")})[!?]?(?:\\.To(?:Lower|Upper)\\(\\))?)\\.Contains\\(`, "g")
      const place = from && at.test(from.code) ? from : source
      return place ? [changed(place, place.code.replace(at, "$1.StartsWith("))] : null
    }
    case "multiply":
      return (
        source && [
          changed(
            source,
            addLinks(source.code, query.end, [".AsSplitQuery()"]),
            source.isShared ? "All repositories share this method. AsSplitQuery() is safe for the others too." : undefined,
          ),
        ]
      )
    case "tracked":
      return source && readFix(around, source)
    case "whole":
      return source && selectFix(around, source)
    case "all":
      return source && pageFix(around, source)
    default:
      return null
  }
}

/** The finding with code of the project in it. Without a safe way to write that, the general idea stays. */
export function withRealCode(finding: Finding, around: Around, readsOnly: boolean): Finding {
  // A command loads rows to work with them. It needs the right ones, not the first page.
  if (finding.id === "all" && around.from && !readsOnly)
    return {
      ...finding,
      why: `${finding.why} This request does not show the rows. It only compares with them, or changes them, so it can ask for just the ones that it needs.`,
      better: [{ before: `.${around.query.end}()`, after: `.Where(x => wanted.Contains(x.Id))\n.${around.query.end}()` }],
      fix: { lookup: "list" },
    }
  const fixes = real(finding, around)?.filter((f) => f !== null) ?? []
  if (fixes.length === 0) return finding
  // With a method of its own there is nothing left to watch out for.
  const { check, ...rest } = finding
  return { ...rest, better: fixes, ...(check && !(finding.id === "tracked" && fixes[0].before === "") ? { check } : {}) }
}

/** `x = service.Get(id).Result` as `x = await service.Get(id)`. Null when it is written in another way. */
export function awaited(code: string): string | null {
  const masked = blank(code)
  const m = /\)\.(Result\b|Wait\(\))/.exec(masked)
  if (!m) return null
  let start = m.index
  for (let depth = 0; start >= 0; start--) {
    if (")]".includes(masked[start])) depth++
    else if ("([".includes(masked[start])) {
      if (depth === 0) break
      depth--
    } else if (depth === 0 && !/[\w.]/.test(masked[start])) break
  }
  const call = `await ${code.slice(start + 1, m.index + 1)}`
  const rest = code.slice(m.index + m[0].length)
  return `${code.slice(0, start + 1)}${/^\??[.[]/.test(rest) ? `(${call})` : call}${rest}`
}

/** Gives the token to a call, in the place that the method has for it. Null when the call is not there. */
export function withToken(code: string, method: string, signature: string): string | null {
  const masked = blank(code)
  const at = masked.indexOf(`.${method}(`)
  if (at < 0) return null
  const open = at + method.length + 1
  const close = closing(masked, open)
  const args = splitTop(code.slice(open + 1, close), ",").filter((a) => a.trim()).length
  const from = signature.indexOf("(", signature.indexOf(method))
  const params = splitTop(signature.slice(from + 1, closing(blank(signature), from)), ",")
  const place = params.findIndex((p) => /\bCancellationToken\b/.test(p))
  const name = /(\w+)\s*(?:=[^,]*)?$/.exec(params[place]?.trim() ?? "")?.[1]
  if (place < 0 || !name) return null
  const token = place === args ? "cancellationToken" : `${name}: cancellationToken`
  return `${code.slice(0, close)}${args > 0 ? ", " : ""}${token}${code.slice(close)}`
}
