import { z } from "zod";

/**
 * Zod pieces for model replies. Open models often get the content right and the form slightly wrong,
 * so these accept the near misses. A missing essential still fails, and the model is told why on its one retry.
 */
export const looseText = z.preprocess((v) => {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("\n");
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}, z.string());

export const looseList = <T extends z.ZodTypeAny>(item: T) => z.preprocess((v) => v ?? [], z.array(item));

const TRUE = new Set(["true", "yes", "1"]);
export const looseFlag = z.preprocess((v) => (typeof v === "boolean" ? v : TRUE.has(String(v).trim().toLowerCase())), z.boolean());

const keyOf = (v: string) => v.toLowerCase().replace(/[\s_-]+/g, "");
const match = <T extends string>(values: readonly T[], v: unknown): T | undefined =>
  typeof v === "string" ? values.find((value) => keyOf(value) === keyOf(v)) : undefined;

/** Anything unknown becomes the fallback. For fields where a wrong answer is harmless, because a person sees it. */
export const looseChoice = <T extends string>(values: readonly [T, ...T[]], fallback: T, aliases: Record<string, T> = {}) => {
  const byAlias = new Map(Object.entries(aliases).map(([k, v]) => [keyOf(k), v]));
  return z.preprocess((v) => match(values, v) ?? (typeof v === "string" ? byAlias.get(keyOf(v)) : undefined) ?? fallback, z.enum(values));
};

/** What was wrong with a reply, in words the model can act on. */
export function describeRejection(json: unknown, error: z.ZodError | null): string {
  if (json === null || typeof json !== "object" || Array.isArray(json)) return "it was not a JSON object";
  const issues = error?.issues.slice(0, 6).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
  return issues?.join("; ") || "it did not match the required format";
}

/** Cut to a maximum length, at a word boundary when one is close. */
export function fit(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd();
}
