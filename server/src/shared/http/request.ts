import type { Request } from "express";
import type { z, ZodTypeAny } from "zod";
import type { Permission } from "../../config/permissions";
import { AppError } from "../errors/AppError";

/** The signed-in person. Every query is scoped by `id`. */
export interface Actor {
  id: string;
  email: string;
  name: string;
  permissions: readonly Permission[];
}

/** Validated input for this route's schema. Throws if the route forgot `validate(schema)`. */
export function input<S extends ZodTypeAny>(req: Request, _schema: S): z.infer<S> {
  if (req.validated === undefined) throw new Error("Route is missing validate(schema)");
  return req.validated as z.infer<S>;
}

export function actorOf(req: Request): Actor {
  if (!req.actor) throw AppError.unauthorised();
  return req.actor;
}

export function bearerToken(req: Request): string {
  const token = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(req.header("authorization") ?? "")?.[1];
  if (!token) throw AppError.unauthorised("Please sign in");
  return token;
}
