import { z } from "zod";
import { AI_LIMITS, PROJECT_LIMITS } from "../../../config/constants";
import { AI_IMAGE_TYPES } from "../../../infrastructure/ai/aiProvider";
import { trimmed } from "../../../shared/utils/zod";
import { AI_FEATURES } from "../domain/features";
import { AI_TOPICS } from "../dto/ai.dto";

export const statusSchema = z.object({ query: z.object({ feature: z.enum(AI_FEATURES).optional() }) });

export const askSchema = z.object({
  body: z.object({
    topic: z.enum(AI_TOPICS),
    question: trimmed(1, AI_LIMITS.question),
    /** What the client's deterministic engine established about the model being asked about. */
    facts: z.string().max(AI_LIMITS.facts),
    history: z
      .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(12_000) }))
      .max(AI_LIMITS.history)
      .refine((h) => h.every((m, i) => m.role === (i % 2 === 0 ? "user" : "assistant")) && h.length % 2 === 0, "History must be question and answer pairs")
      .default([]),
  }),
});

const tableName = z.string().min(1).max(128);

const image = z.object({
  mimeType: z.enum(AI_IMAGE_TYPES),
  data: z
    .string()
    .min(1)
    .max(2_000_000)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, "Must be base64"),
  name: z.string().trim().max(120).optional(),
});

export const modelDraftBodySchema = z.object({
  body: z.object({
    description: trimmed(0, AI_LIMITS.description),
    images: z.array(image).max(AI_LIMITS.images).default([]),
    existingTables: z.array(tableName).max(PROJECT_LIMITS.entities).default([]),
    currentDraft: z.string().max(30_000).default(""),
    answers: z
      .array(z.object({ question: trimmed(1, 300), answer: trimmed(1, 1000) }))
      .max(20)
      .default([]),
  }),
});

export const designReviewBodySchema = z.object({
  body: z.object({
    name: z.string().trim().max(120),
    notes: z.string().trim().max(500),
    facts: z.string().min(1).max(AI_LIMITS.facts),
    tables: z
      .array(z.object({ name: tableName, columns: z.array(z.string().max(128)).max(PROJECT_LIMITS.attributes) }))
      .min(1, "Add a table first")
      .max(PROJECT_LIMITS.entities),
    /** What the client's rule engine has already reported. */
    alreadyFound: z.array(z.string().max(400)).max(40).default([]),
  }),
});

export const userStoriesBodySchema = z.object({
  body: z.object({
    name: z.string().trim().max(120),
    notes: z.string().trim().max(500),
    /** Who uses the app and what for, in the person's own words. */
    about: z.string().trim().max(1000).default(""),
    facts: z.string().min(1).max(AI_LIMITS.storyFacts),
    /** What the stories may be about. */
    tables: z.array(tableName).min(1, "Add a table first").max(PROJECT_LIMITS.entities),
    /** The person chose these tables out of a larger project, so stories about others are unwanted. */
    focused: z.boolean().default(false),
  }),
});

export type AskInput = z.infer<typeof askSchema>["body"];
export type ModelDraftBody = z.infer<typeof modelDraftBodySchema>["body"];
export type DesignReviewBody = z.infer<typeof designReviewBodySchema>["body"];
export type UserStoriesBody = z.infer<typeof userStoriesBodySchema>["body"];
