/** Small helpers shared by the C# and TypeScript readers. */

export const stripComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'])\/\/[^\n]*/g, "$1")

/** The text between the bracket at `open` and its partner, and the position after it. */
export function balanced(text: string, open: number, pair = "{}"): { body: string; end: number } {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === pair[0]) depth++
    if (text[i] === pair[1] && --depth === 0) return { body: text.slice(open + 1, i), end: i + 1 }
  }
  return { body: text.slice(open + 1), end: text.length }
}

export const deleteRule = (text: string) =>
  (/cascade/i.test(text) ? "cascade" : /set[\s_-]*null/i.test(text) ? "set-null" : "restrict") as "cascade" | "set-null" | "restrict"
