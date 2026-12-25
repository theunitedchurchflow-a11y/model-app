import { z } from "zod";

export const uuid = z.string().uuid();
export const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
export const idParams = (name = "id") => z.object({ [name]: uuid } as Record<"id", typeof uuid>);
