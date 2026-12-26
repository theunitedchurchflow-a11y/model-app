import { targetOf, type CodeBase } from "./codeBase"
import { isColumn, readCondition, type Condition, type Side } from "./conditions"
import { readLambda } from "./csharp"
import type { DbQuery } from "./queries"
import { filtersOf, selected, spoken, stageWords, whenWords } from "./words"

/**
 * Judges how a query behaves when its table grows, and says what would be better. The numbers are estimates: they show how
 * the work grows, not how many milliseconds it takes.
 */

export type Level = "slow" | "watch" | "tip"

/** A change to make in one place. */
export interface Fix {
  /** Empty when something is added. */
  before: string
  after: string
  /** Where it is. Without this it is only the idea, with names to fill in. */
  path?: string
  line?: number
  note?: string
}

export interface Finding {
  id: string
  level: Level
  title: string
  why: string
  /** What to write instead. */
  better?: Fix[]
  /** The columns that it is about. */
  columns?: string[]
  /** What has to be true before changing it. */
  check?: string
  /** What the change does to the work. */
  fix?: Partial<Facts>
}

/** How the rows are found: directly by key, by a list of keys, through an index, by reading the whole table, or without any filter. */
type Lookup = "key" | "list" | "index" | "scan" | "all"

export interface Facts {
  lookup: Lookup
  /** One answer, such as true or a number, instead of rows. */
  isValue: boolean
  /** Stops at the first row. */
  isOne: boolean
  isPaged: boolean
  /** Lists that are brought along with every row. */
  lists: number
  isSplit: boolean
  /** Whole rows, instead of a few columns. */
  isWhole: boolean
  isTracked: boolean
  isLooped: boolean
}

export interface Work {
  /** Rows the database has to look at. */
  read: number
  /** Rows sent to the app. */
  sent: number
  /** Times that the app waits for the database. */
  trips: number
}

/** In the estimates: how many rows a filter finds of 100, the size of a page, a list, an included list and a loop. */
export const ASSUMED = { share: 0.01, page: 20, list: 20, included: 10, loop: 20 }

const ORDER: Lookup[] = ["key", "list", "index", "scan", "all"]

export function workOf(facts: Facts, rows: number): Work {
  const { share, page, list, included, loop } = ASSUMED
  const few = Math.max(1, Math.round(rows * share))
  const found = { key: 1, list: Math.min(list, rows), index: few, scan: few, all: rows }[facts.lookup]
  const wanted = facts.isOne ? 1 : facts.isPaged ? Math.min(page, found) : found
  const looked =
    facts.lookup === "scan" || facts.lookup === "all" ? (facts.lookup === "all" && (facts.isPaged || facts.isOne) && !facts.isValue ? wanted : rows) : found
  const extra = facts.isSplit ? facts.lists * included : facts.lists > 0 ? included ** facts.lists - 1 : 0
  const times = facts.isLooped ? loop : 1
  return {
    read: (looked + wanted * facts.lists * included) * times,
    sent: (facts.isValue ? 1 : wanted * (1 + extra)) * times,
    trips: (1 + (facts.isSplit ? facts.lists : 0)) * times,
  }
}

interface Use {
  column: string
  /** Something is done to the column first, or only a part of it is compared, so that an index does not help. */
  spoiled: "lowered" | "inside" | null
}

/** The columns that a condition is about, and the quickest way to find the rows that meet it. */
function lookupOf(c: Condition, indexed: (path: string[]) => Lookup): { lookup: Lookup; uses: Use[] } {
  const on = (side: Side, equal: boolean): { lookup: Lookup; uses: Use[] } => {
    if (!isColumn(side)) return { lookup: "scan", uses: [] }
    const spoiled = side.lowered ? "lowered" : null
    const lookup = spoiled || !equal ? "scan" : indexed(side.column)
    return { lookup, uses: equal ? [{ column: side.column.join("."), spoiled }] : [] }
  }
  switch (c.kind) {
    case "and": {
      const all = c.parts.map((p) => lookupOf(p, indexed))
      const best = all.reduce((a, b) => (ORDER.indexOf(b.lookup) < ORDER.indexOf(a.lookup) ? b : a))
      // Once one condition finds a few rows, the others only have to check those.
      return ORDER.indexOf(best.lookup) < ORDER.indexOf("scan") ? best : { lookup: "scan", uses: all.flatMap((a) => a.uses) }
    }
    case "or": {
      const all = c.parts.map((p) => lookupOf(p, indexed))
      const worst = all.reduce((a, b) => (ORDER.indexOf(b.lookup) > ORDER.indexOf(a.lookup) ? b : a))
      return { lookup: worst.lookup === "key" ? "index" : worst.lookup, uses: all.filter((a) => a.lookup === "scan").flatMap((a) => a.uses) }
    }
    case "in": {
      const found = on(c.column, true)
      return { ...found, lookup: found.lookup === "key" ? "list" : found.lookup }
    }
    case "like":
      return isColumn(c.column)
        ? { lookup: "scan", uses: [{ column: c.column.column.join("."), spoiled: c.how === "StartsWith" ? null : "inside" }] }
        : { lookup: "scan", uses: [] }
    case "compare": {
      const side = isColumn(c.left) ? c.left : c.right
      return on(side, c.sign === "==")
    }
    default:
      return { lookup: "scan", uses: [] }
  }
}

export function factsOf(query: DbQuery, base: CodeBase): { facts: Facts; uses: Use[]; lists: string[] } {
  const entity = base.entity(query.entity)
  const indexed = (path: string[]): Lookup => {
    if (path.length === 1) return path[0] === "Id" ? "key" : entity?.indexed.has(path[0]) ? "index" : "scan"
    const type = entity?.properties.get(path[0])
    const other = type ? base.entity(targetOf(type).name) : undefined
    return other && (path[1] === "Id" || other.indexed.has(path[1])) ? "index" : "scan"
  }
  let lookup: Lookup = "all"
  let uses: Use[] = []
  let isUnknown = false
  for (const filter of filtersOf(query)) {
    const c = readCondition(filter)
    if (!c) {
      isUnknown = true
      continue
    }
    const found = lookupOf(c, indexed)
    if (ORDER.indexOf(found.lookup) < ORDER.indexOf(lookup)) lookup = found.lookup
    uses = [...uses, ...found.uses]
  }
  // The filter comes from the caller. Whoever calls it with a good one is not blamed.
  if (isUnknown && lookup === "all") lookup = "index"
  if (lookup !== "scan") uses = []
  const has = (op: RegExp) => query.stages.some((s) => op.test(s.op))
  const lists = query.stages.flatMap((s) => {
    const nav = s.op === "Include" ? /^\w+!?\.(\w+)/.exec(readLambda(s.args[0] ?? "")?.body ?? "")?.[1] : undefined
    const type = nav ? entity?.properties.get(nav) : undefined
    return nav && type && targetOf(type).isMany ? [nav] : []
  })
  const isValue = /^(?:Any|All|Count|LongCount|Sum|Max|Min|Average|Execute)/.test(query.end)
  const isWhole = selected(query) === null && !has(/^GroupBy$/) && !isValue
  return {
    facts: {
      lookup,
      isValue,
      isOne: /^(?:First|Single|Last|Find)/.test(query.end),
      isPaged: has(/^Take$/),
      lists: isValue ? 0 : new Set(lists).size,
      isSplit: has(/^AsSplitQuery$/),
      isWhole,
      isTracked: isWhole && !has(/^AsNoTracking/),
      isLooped: query.loop !== null,
    },
    uses,
    lists: [...new Set(lists)],
  }
}

const listed = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all.join())
/** `10 × 10 = 100` */
const times = (each: number, n: number) => `${Array(n).fill(each).join(" × ")} = ${(each ** n).toLocaleString("en")}`

const INDEXABLE = /^(?:string|int|long|short|Guid|DateTime|DateOnly|DateTimeOffset|decimal|TId)\??$/

/** `readsOnly`: the request only shows data, so nothing that it loads is going to be changed. */
export function judge(query: DbQuery, base: CodeBase, readsOnly: boolean): Finding[] {
  if (query.kind === "track") return []
  const { facts, uses, lists } = factsOf(query, base)
  const { entity } = query
  const found: Finding[] = []
  const properties = base.entity(entity)?.properties
  const plural = base.tableName(entity)

  if (query.loop) {
    const item = query.loop.replace(/^.*\./, "")
    found.push({
      id: "loop",
      level: "slow",
      title: "Asks the database again for every item",
      why: `This is inside a loop over ${spoken(item)}. With 100 items the app waits for the database 100 times, one after another. Asking once for all of them takes one trip.`,
      better: [
        {
          before: `foreach (var item in ${item})\n{\n    var found = await …(x => x.Id == item.Id);\n}`,
          after: `var ids = ${item}.Select(item => item.Id).ToList();\nvar found = await …(x => ids.Contains(x.Id));\nvar byId = found.ToDictionary(x => x.Id);`,
        },
      ],
      fix: { isLooped: false, lookup: facts.lookup === "key" ? "list" : facts.lookup },
    })
  }

  const lowered = uses.filter((u) => u.spoiled === "lowered")
  if (lowered.length > 0) {
    const names = lowered.map((u) => u.column)
    found.push({
      id: "lowered",
      level: "watch",
      title: "ToLower() makes the database read every row",
      columns: names,
      why: `An index works like the one at the back of a book: sorted by the words as they are written. ToLower() changes ${names.join(" and ")} in every row first, so the index is of no use and all rows are read.`,
      better: [
        {
          before: names.map((n) => `x.${n}.ToLower() == request.${n}.ToLower()`).join(" || "),
          after: `${names.map((n) => `x.${n} == request.${n}`).join(" || ")}\n\n// In the configuration of ${entity}:\n${names.map((n) => (base.entity(entity)?.indexed.has(n) ? `// ${n} already has an index.` : `builder.HasIndex(x => x.${n});`)).join("\n")}`,
        },
      ],
      check:
        "SQL Server ignores capitals by itself, unless your database was set up otherwise. PostgreSQL does not, so there you would index the lower-case text instead.",
      fix: { lookup: "index" },
    })
  }

  const inside = uses.filter((u) => u.spoiled === "inside")
  if (inside.length > 0)
    found.push({
      id: "inside",
      level: "tip",
      title: "Searches for a piece of text inside a column",
      columns: inside.map((u) => u.column),
      why: `The text can be anywhere in ${inside.map((u) => u.column).join(" and ")}, so every row is read. That is normal for a search box. On a large table, looking only at the start of the text is much quicker.`,
      better: [{ before: `x.${inside[0].column}.Contains(search)`, after: `x.${inside[0].column}.StartsWith(search)` }],
      check: "Only when finding it at the start is good enough for the people who search.",
      fix: { lookup: "index" },
    })

  const bare = [
    ...new Set(uses.filter((u) => u.spoiled === null && !u.column.includes(".") && INDEXABLE.test(properties?.get(u.column) ?? "")).map((u) => u.column)),
  ]
  if (bare.length > 0 && lowered.length === 0 && inside.length === 0)
    found.push({
      id: "index",
      level: "watch",
      title: `No index on ${bare.join(" and ")}`,
      columns: bare,
      why: `Without an index the database reads all ${plural} to find the ones it needs. An index lets it go straight to them, the way the index at the back of a book does.`,
      better: [
        {
          before: `// ${entity} has no index on ${bare.join(" or ")}.`,
          after: `// In the configuration of ${entity}:\nbuilder.HasIndex(x => ${bare.length === 1 ? `x.${bare[0]}` : `new { ${bare.map((b) => `x.${b}`).join(", ")} }`});`,
        },
      ],
      check: "Worth it when the table is large or this is asked often. Each index makes saving a little slower. It needs a new migration.",
      fix: { lookup: "index" },
    })

  if (facts.lookup === "all" && !facts.isPaged && !facts.isOne && !facts.isValue)
    found.push({
      id: "all",
      // With a condition it is usually what happens when the app asks for no page.
      level: query.when ? "tip" : "watch",
      title: `${query.when ? "Can load" : "Loads"} all ${plural}`,
      why: `There is no filter and no page, so every row is sent to the app. That is fine for a short list that hardly grows, such as units. It gets slower with every row that is added.${query.when ? ` ${whenWords(query.when).replace(/(request) was not found/, "$1 was not sent")}.` : ""}`,
      better: [
        {
          before: `.ToListAsync(cancellationToken)`,
          after: `.OrderBy(x => x.${properties?.has("SequentialId") ? "SequentialId" : "Id"})\n.Skip((page - 1) * pageSize)\n.Take(pageSize)\n.ToListAsync(cancellationToken)`,
        },
      ],
      ...(query.when ? { check: "The app may count on getting everything, for example to fill a list to choose from." } : {}),
      fix: { isPaged: true },
    })

  if (lists.length > 1 && !facts.isSplit && !facts.isValue)
    found.push({
      id: "multiply",
      // One row with two lists stays bearable. Many rows, or a third list, do not.
      level: facts.isOne && lists.length < 3 ? "watch" : "slow",
      title: `${listed(lists)} multiply each other`,
      why: `These lists come back in one table, where every item of one is repeated for every item of the others. With 10 in each, the database sends ${times(10, lists.length)} rows for a single ${entity}. With 50 in each, ${times(50, lists.length)}. AsSplitQuery() asks for each list by itself, so that nothing is repeated.`,
      better: [
        {
          before: lists.map((l) => `.Include(x => x.${l})`).join("\n"),
          after: `${lists.map((l) => `.Include(x => x.${l})`).join("\n")}\n.AsSplitQuery()`,
        },
      ],
      fix: { isSplit: true },
    })

  if (readsOnly && facts.isWhole && !/^Find/.test(query.end)) {
    const isMore = lists.length > 0 || query.stages.some((s) => s.op === "Include") || !facts.isOne
    if (facts.isTracked)
      found.push({
        id: "tracked",
        level: "tip",
        title: "Keeps a copy of every row to watch for changes",
        why: "This request only shows data. Entity Framework still remembers each row in case you change it, which costs memory and time.",
        check:
          "When another request uses the same method to change and save these rows, leave this one as it is and make a second method for reading. Without tracking, those changes would not be saved.",
        better: [{ before: `.${query.end}(…)`, after: `.AsNoTracking()\n.${query.end}(…)` }],
        fix: { isTracked: false },
      })
    if (isMore)
      found.push({
        id: "whole",
        level: "tip",
        title: "Brings whole rows, to show only some columns",
        why: `Every column of ${entity} is sent to the app, and then a few are copied into the answer. With Select inside the query, only those columns leave the database, and Include is not needed any more.`,
        better: [
          {
            before: `.${query.end}(…)`,
            after: `.Select(x => new ${entity}Dto { Id = x.Id, … })\n.${query.end}(…)`,
          },
        ],
        fix: { isWhole: false, isTracked: false, lists: 0 },
      })
  }
  return found
}

/** Tells findings apart. The same advice about other code is another finding. */
export const keyOf = (f: Finding): string => [f.id, f.title, ...(f.better ?? []).map((b) => `${b.path ?? ""}${b.before}${b.after}`)].join("\n")

export const WORST: Record<Level, number> = { slow: 0, watch: 1, tip: 2 }
export const worstOf = (findings: { level: Level }[]): Level | null =>
  findings.reduce<Level | null>((w, f) => (w === null || WORST[f.level] < WORST[w] ? f.level : w), null)

/** What happens to the rows of a table on their way through a query. */
export interface Layer {
  code: string
  say: string
  /** Rows that are left after it. Unknown for a step that only changes how the question is asked. */
  rows: number | null
}

const END_WORDS: [RegExp, string][] = [
  [/^Any/, "Only answers yes or no. No row leaves the database."],
  [/^All/, "Checks that every row passes. Only yes or no comes back."],
  [/^(?:Count|LongCount)/, "Counts them. Only the number comes back."],
  [/^(?:Sum|Max|Min|Average)/, "Works out one value. Only that comes back."],
  [/^(?:First|Find)/, "Takes the first row, and stops looking."],
  [/^Single/, "Takes the one row, after checking that there is no second one."],
  [/^Last/, "Takes the last row."],
  [/^Execute/, "Changes them inside the database, without loading them."],
]

export function layersOf(query: DbQuery, facts: Facts, table: string, rows: number): Layer[] {
  const work = workOf({ ...facts, isLooped: false, lists: 0 }, rows)
  const found = workOf({ ...facts, isLooped: false, lists: 0, isOne: false, isPaged: false, isValue: false }, rows).sent
  const filters = query.stages.filter((s) => s.op === "Where").length
  let left = rows
  let seen = 0
  const layers: Layer[] = [{ code: table, say: "All rows of the table.", rows }]
  for (const stage of query.stages) {
    if (stage.op === "Where") {
      seen++
      // The last filter ends with what is found. Those before it are somewhere in between.
      left = seen === filters ? found : Math.max(found, Math.round(left / 4))
    }
    if (stage.op === "Take") left = Math.min(left, ASSUMED.page)
    const changes = /^(?:Where|Take)$/.test(stage.op)
    layers.push({ code: `.${stage.op}(${stage.args.join(", ")})`, say: stageWords(stage), rows: changes ? left : null })
  }
  layers.push({
    code: `.${query.end}()`,
    say: END_WORDS.find(([at]) => at.test(query.end))?.[1] ?? "Now the question goes to the database, and the rows come back to the app.",
    rows: facts.isValue ? null : work.sent,
  })
  return layers
}

/** The same query after the advice was followed. Null when that would not change the work. */
export function betterFacts(facts: Facts, findings: Finding[]): Facts | null {
  const fixes = findings.flatMap((f) => (f.fix ? [f.fix] : []))
  if (fixes.length === 0) return null
  return Object.assign({ ...facts }, ...fixes) as Facts
}
