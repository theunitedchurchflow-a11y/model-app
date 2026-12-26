import { z } from "zod";
import { AI_LIMITS } from "../../../config/constants";
import { paginationQuery } from "../../../shared/pagination/paginate";
import { uuid } from "../../../shared/utils/zod";

export const historySchema = z.object({ query: z.object(paginationQuery) });
export const clearHistorySchema = z.object({ body: z.object({ dryRun: z.boolean() }) });
export const accountsSchema = z.object({ query: z.object({ ...paginationQuery, search: z.string().trim().max(100).optional() }) });
export const meteringSchema = z.object({ body: z.object({ metered: z.boolean() }) });
export const grantSchema = z.object({
  body: z.object({
    userId: uuid,
    amount: z
      .number()
      .int("Enter a whole number")
      .min(-AI_LIMITS.maxGrant)
      .max(AI_LIMITS.maxGrant)
      .refine((n) => n !== 0, "Enter how many tokens"),
    note: z.string().trim().max(300).optional(),
  }),
});
export const reportSchema = z.object({ query: z.object({ days: z.enum(["7", "30", "90"]).default("30").transform(Number) }) });

export type AccountsQuery = z.infer<typeof accountsSchema>["query"];
export type GrantInput = z.infer<typeof grantSchema>["body"];
