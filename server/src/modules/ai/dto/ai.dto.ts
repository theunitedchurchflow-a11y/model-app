export const AI_TOPICS = ["relationship", "model", "lesson"] as const;
export type AiTopic = (typeof AI_TOPICS)[number];

export interface AiStatusDTO {
  available: boolean;
  provider: string | null;
}
