/** The one list of AI features. An id is also the key in the usage log and in a provider key's per-feature models. Mirrored by the client. */
export const AI_FEATURES = ["tutor", "model_draft", "design_review", "user_stories"] as const;
export type AiFeature = (typeof AI_FEATURES)[number];
