import { rateLimit } from "express-rate-limit";
import { ApiResponse } from "../response/apiResponse";

const limiter = (minutes: number, max: number, message: string, failuresOnly = false) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: failuresOnly,
    handler: (_req, res) => {
      res.status(429).json(ApiResponse.error(message, 429));
    },
  });

/** Generous because the editor autosaves. */
export const apiRateLimiter = limiter(5, 600, "Too many requests. Please slow down for a moment.");

/** Slows password guessing. Only failures count, so a classroom sharing one IP can still sign in. */
export const credentialRateLimiter = limiter(15, 20, "Too many attempts. Try again in a few minutes.", true);

/** Keyed by IP: these requests cost money, and accounts are free to create. */
export const aiRateLimiter = limiter(15, 30, "You have asked a lot of questions in a short time. Try again in a few minutes.");
