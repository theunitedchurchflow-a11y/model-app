import type { NextFunction, Request, Response } from "express";
import { AuthService } from "../../modules/auth/services/auth.service";
import { AppError } from "../errors/AppError";
import { bearerToken } from "../http/request";

/** Resolves the session token to `req.actor`. Mounted once, in app.ts. */
export async function authMiddleware(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const user = await AuthService.Instance.resolve(bearerToken(req));
  if (!user) throw AppError.unauthorised("Your session has ended. Please sign in again.");
  req.actor = user;
  next();
}
