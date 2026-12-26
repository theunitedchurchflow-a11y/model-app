import type { DataType } from "../types"
import { rawColumn, type RawEntity } from "./raw"

/** What the C# and TypeScript readers share: columns that a class gets from the classes above it. */
export interface Base {
  name: string
  /** What stands between the angle brackets: `Guid` in `BaseEntity<Guid>`. */
  args: string[]
}

export interface TypeSource {
  name: string
  body: string
  /** The names of its own type parameters: `T` in `class BaseEntity<T>`. */
  generics: string[]
  bases: Base[]
  /** Written to be inherited from, as far as the source shows: abstract, or generic. */
  shared: boolean
}

/** The same class found twice, in a file and in what was pasted, or in two folders that overlap, is one class. */
export function onlyOnce<T extends TypeSource>(types: T[]): T[] {
  const seen = new Set<string>()
  return types.filter((t) => {
    const key = `${t.name}<${t.generics.length}>${t.body.replace(/\s+/g, "")}`
    return !seen.has(key) && seen.add(key)
  })
}

export const isBaseName = (name: string): boolean => /^Base[A-Z]|Base$|^Entity$/.test(name)

/** C# allows `BaseEntity` and `BaseEntity<T>` side by side. */
const isBase = (t: TypeSource, b: Base) => t.name === b.name && t.generics.length === b.args.length

/** A class that exists to be inherited from is not a table. Its columns belong to the classes below it. */
export const isOnlyABase = (t: TypeSource, all: TypeSource[]): boolean => t.shared && all.some((d) => d.bases.some((b) => isBase(t, b)))

/** The members of a class with those of the classes above it, and the classes above it that were not pasted. */
export function withInherited<S extends TypeSource, M extends { name: string; type: string }>(
  t: S,
  all: S[],
  read: (body: string) => M[],
  below: S[] = [],
): { members: (M & { owner: string })[]; missing: Base[] } {
  const own = read(t.body).map((m) => ({ ...m, owner: t.name }))
  const members: (M & { owner: string })[] = []
  const missing: Base[] = []
  for (const base of t.bases) {
    const parent = all.find((x) => isBase(x, base))
    if (!parent) {
      missing.push(base)
      continue
    }
    if (parent === t || below.includes(parent)) continue
    const above = withInherited(parent, all, read, [...below, t])
    /** Inside `BaseEntity<T>`, `T` means whatever this class passed for it. */
    const bind = (type: string) => type.replace(/\w+/g, (word) => base.args[parent.generics.indexOf(word)] ?? word)
    const isNew = (m: { name: string }) => ![...own, ...members].some((o) => o.name === m.name)
    members.push(...above.members.filter(isNew).map((m) => ({ ...m, type: bind(m.type) })))
    missing.push(...above.missing.map((b) => ({ ...b, args: b.args.map(bind) })))
  }
  return { members: [...members, ...own], missing }
}

/** Handles models whose key must be in a class that was not pasted, and says so once for each such class. */
export function missingKeys(keyName: string, types: Record<string, DataType>, known: RawEntity[]) {
  const notes = new Map<string, { assumed: boolean; base: string; owners: string[] }>()
  return {
    /** `BaseEntity<Guid>` says what its key is even when the class itself was not pasted. */
    fill(entity: RawEntity, base: Base | undefined): void {
      if (!base || entity.attributes.some((a) => a.isPrimaryKey)) return
      const type = base.args.length === 1 ? types[base.args[0]] : undefined
      if (type) entity.attributes.unshift(rawColumn(keyName, type, { isPrimaryKey: true }))
      // The project already knows its key, so there is nothing to tell.
      if (known.some((k) => k.name === entity.name && k.attributes.some((a) => a.isPrimaryKey))) return
      const text = base.args.length > 0 ? `${base.name}<${base.args.join(", ")}>` : base.name
      const owners = notes.get(text)?.owners ?? []
      notes.set(text, { assumed: type !== undefined, base: base.name, owners: [...owners, entity.name] })
    },
    warnings: (): string[] =>
      [...notes].map(([text, { assumed, base, owners }]) => {
        const who = new Intl.ListFormat("en").format(owners)
        return assumed
          ? `${who} got an ${keyName} column as the key, because of ${text}. Paste ${base} too if it holds other columns.`
          : `No key was found for ${who}. Paste ${base} too, because the key is probably there.`
      }),
  }
}
