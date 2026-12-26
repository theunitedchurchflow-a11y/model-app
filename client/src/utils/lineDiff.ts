export interface DiffLine {
  kind: "same" | "old" | "new"
  text: string
  /** Where the changed part of the line starts and ends, when it is a new version of another line. */
  part?: [number, number]
}

/** The part of a line that is different in the other one. */
function partOf(text: string, other: string): [number, number] {
  let start = 0
  while (start < text.length && text[start] === other[start]) start++
  let end = 0
  while (end < Math.min(text.length, other.length) - start && text.at(-1 - end) === other.at(-1 - end)) end++
  return [start, text.length - end]
}

/** Puts each line that is taken out next to the one that comes in its place, to find what changed in it. */
function withParts(lines: DiffLine[]): DiffLine[] {
  const result = [...lines]
  for (let i = 0; i < lines.length;) {
    const run = (kind: DiffLine["kind"], from: number) => {
      let n = 0
      while (lines[from + n]?.kind === kind) n++
      return n
    }
    const old = run("old", i)
    const fresh = run("new", i + old)
    if (old > 0 && old === fresh)
      for (let k = i; k < i + old; k++) {
        const [a, b] = [lines[k], lines[k + old]]
        result[k] = { ...a, part: partOf(a.text, b.text) }
        result[k + old] = { ...b, part: partOf(b.text, a.text) }
      }
    i += Math.max(1, old + fresh)
  }
  return result
}

/** What to take out and what to put in, line by line. Meant for a method, not for whole files. */
export function lineDiff(before: string, after: string): DiffLine[] {
  const [a, b] = [before, after].map((t) => (t === "" ? [] : t.split("\n")))
  // The longest run of lines that both have, from each pair of places on.
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1])
  const lines: DiffLine[] = []
  let [i, j] = [0, 0]
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ kind: "same", text: a[i] })
      i++
      j++
    } else if (i < a.length && (j === b.length || common[i + 1][j] >= common[i][j + 1])) lines.push({ kind: "old", text: a[i++] })
    else lines.push({ kind: "new", text: b[j++] })
  }
  return withParts(lines)
}

/** Leaves out lines that stay the same, except those next to a change. A number stands for how many are left out. */
export function aroundChanges(lines: DiffLine[], near = 2): (DiffLine | number)[] {
  const changes = lines.flatMap((l, i) => (l.kind === "same" ? [] : [i]))
  const shown: (DiffLine | number)[] = []
  lines.forEach((l, i) => {
    if (changes.some((c) => Math.abs(c - i) <= near)) shown.push(l)
    else if (typeof shown.at(-1) === "number") shown[shown.length - 1] = (shown.at(-1) as number) + 1
    else shown.push(1)
  })
  return shown
}
