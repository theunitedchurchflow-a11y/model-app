/** With fewer things than this in a list, all of them can be seen at once. */
export const SEARCH_FROM = 8

/** `Activity Log`, `activity_log` and `ActivityLog` are the same thing to someone who is searching. */
export const plain = (text: string): string => text.toLowerCase().replace(/[\s_]/g, "")

/** The one that Enter opens: `Activity` before `ActivityGroup`. */
export const bestMatch = <T extends { name: string }>(found: T[], needle: string): T | undefined =>
  found.find((x) => plain(x.name.replace(/\.\w+$/, "")) === needle) ?? found.find((x) => plain(x.name).startsWith(needle)) ?? found[0]
