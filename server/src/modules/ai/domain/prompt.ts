/** Every tag any prompt uses. A new prompt adds its tags here, or `inert` cannot protect them. */
const PROMPT_TAGS = [
  "facts",
  "focus",
  "question",
  "project",
  "description",
  "answers",
  "current_draft",
  "existing_tables",
  "already_found",
  "not_visible_to_you",
] as const;
type PromptTag = (typeof PROMPT_TAGS)[number];

const TAG = new RegExp(`<(?=\\s*/?\\s*(${PROMPT_TAGS.join("|")})\\b)`, "gi");

/** Makes text that a person typed unable to open or close the tags that mark it as data. */
export const inert = (text: string): string => text.replace(TAG, "‹");

/** A tagged section holding someone's words, or nothing when there are none. */
export function section(tag: PromptTag, body: string): string {
  const text = inert(body).trim();
  return text ? `<${tag}>\n${text}\n</${tag}>` : "";
}

export const joinSections = (...parts: string[]): string => parts.filter(Boolean).join("\n\n");
