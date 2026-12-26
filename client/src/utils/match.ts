/** With fewer things than this in a list, all of them can be seen at once. */
export const SEARCH_FROM = 8

/** `Activity Log`, `activity_log` and `ActivityLog` are the same thing to someone who is searching. */
export const plain = (text: string): string => text.toLowerCase().replace(/[\s_]/g, "")

const rank = (name: string, needle: string) => (plain(name.replace(/\.\w+$/, "")) === needle ? 0 : plain(name).startsWith(needle) ? 1 : 2)

/** `Role`, then `RoleGroup`, then `UserRole`. */
export const bestFirst = <T extends { name: string }>(found: T[], needle: string): T[] => [...found].sort((a, b) => rank(a.name, needle) - rank(b.name, needle))

/** The one that Enter opens. */
export const bestMatch = <T extends { name: string }>(found: T[], needle: string): T | undefined => bestFirst(found, needle)[0]
