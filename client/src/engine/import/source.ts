/** Small helpers shared by the C# and TypeScript readers. */

export const stripComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'])\/\/[^\n]*/g, "$1")

/** Where the code declares a model: the position of its name. */
export function findDeclaration(source: string, model: string): { start: number; end: number } | null {
  // A name that was taken already got a number behind it: `User2`.
  for (const name of new Set([model, model.replace(/\d+$/, "")])) {
    const pattern = new RegExp(
      `^(?![ \\t]*(?:\\/\\/|--|\\*|\\/\\*)).*?(?:\\b(?:class|record|struct|interface|type|model|table(?:\\s+if\\s+not\\s+exists)?)\\s+(?:["\`[]?\\w+["\`\\]]?\\.)?["\`[]?(${name})\\b|"(${name})"\\s*:)`,
      "im",
    )
    const found = name ? pattern.exec(source) : null
    const at = found ? found.index + found[0].lastIndexOf(found[1] ?? found[2]) : -1
    if (at >= 0) return { start: at, end: at + name.length }
  }
  return null
}

/** Names that stand for a fixed set of words: `enum Status { … }`, and in TypeScript also `type Status = "open" | "closed"`. */
export const enumNames = (text: string): Set<string> =>
  new Set([...text.matchAll(/\benum\s+(\w+)|\btype\s+(\w+)\s*=\s*\|?\s*["'][^;{]*?(?:;|\n\s*\n|$)/g)].map((m) => m[1] ?? m[2]))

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
