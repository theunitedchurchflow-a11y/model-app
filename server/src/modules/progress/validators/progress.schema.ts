import { z } from "zod";

export const saveProgressSchema = z.object({
  params: z.object({ lessonId: z.string().regex(/^[a-z0-9-]{1,60}$/) }),
  body: z
    .object({
      exerciseDone: z.boolean(),
      quizScore: z.number().int().min(0).max(50).nullable(),
      quizTotal: z.number().int().min(1).max(50).nullable(),
      completed: z.boolean(),
    })
    .refine((b) => b.quizScore === null || (b.quizTotal !== null && b.quizScore <= b.quizTotal), {
      message: "Score is higher than the total",
      path: ["quizScore"],
    }),
});

export const emptySchema = z.object({});

export type SaveProgressInput = z.infer<typeof saveProgressSchema>["body"];
