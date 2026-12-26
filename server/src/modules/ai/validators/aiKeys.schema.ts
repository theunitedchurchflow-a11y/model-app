import { z } from "zod";
import { AI_LIMITS } from "../../../config/constants";
import { AI_PROVIDERS } from "../../../infrastructure/ai/aiProvider";
import { idParams, trimmed, uuid } from "../../../shared/utils/zod";
import { AI_FEATURES } from "../domain/features";

const provider = z.enum(AI_PROVIDERS);
const model = trimmed(1, 200);
const apiKey = z
  .string()
  .trim()
  .max(500)
  .regex(/^[\x21-\x7e]*$/, "A key has no spaces or special characters");
/** An empty box means "leave it as it is", or none at all for a new key. */
const typedKey = apiKey.optional().transform((k) => k || undefined);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v || null));
const baseUrl = optionalText(500);
const choice = { name: optionalText(60), model, chatModel: optionalText(200) };

export const addKeySchema = z.object({ body: z.object({ ...choice, provider, apiKey: apiKey.default(""), baseUrl, makeActive: z.boolean().default(false) }) });
export const updateKeySchema = z.object({ params: idParams(), body: z.object({ ...choice, apiKey: typedKey, baseUrl }) });
export const keyModelsSchema = z.object({ body: z.object({ provider, apiKey: apiKey.default(""), baseUrl }) });
export const savedKeyModelsSchema = z.object({ params: idParams(), body: z.object({ apiKey: typedKey, baseUrl }) });
export const keyIdSchema = z.object({ params: idParams() });
export const keyModelSchema = z.object({ params: idParams(), body: z.object({ model }) });
export const favoriteModelsSchema = z.object({ params: idParams(), body: z.object({ models: z.array(model).max(AI_LIMITS.favoriteModels) }) });
export const keyUsageSchema = z.object({ query: z.object({ since: z.coerce.date() }) });

const feature = z.object({ feature: z.enum(AI_FEATURES) });
export const featureSchema = z.object({ params: feature });
export const featureModelSchema = z.object({ params: feature, body: z.object({ keyId: uuid, model }) });

export type AddKeyInput = z.infer<typeof addKeySchema>["body"];
export type UpdateKeyInput = z.infer<typeof updateKeySchema>["body"];
export type KeyModelsInput = z.infer<typeof keyModelsSchema>["body"];
export type SavedKeyModelsInput = z.infer<typeof savedKeyModelsSchema>["body"];
