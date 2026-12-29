import { z } from "zod";
import { uuid } from "../../../shared/utils/zod";

/** Sent in the body, because addresses are written to the log. */
export const invitationTokenSchema = z.object({ body: z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/, "This link is not complete") }) });
export const invitationIdSchema = z.object({ params: z.object({ id: uuid, invitationId: uuid }) });
