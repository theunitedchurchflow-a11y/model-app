import { z } from "zod";
import { AI_LIMITS } from "../../../config/constants";
import { trimmed } from "../../../shared/utils/zod";
import { AI_TOPICS } from "../dto/ai.dto";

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

export type AskInput = z.infer<typeof askSchema>["body"];
