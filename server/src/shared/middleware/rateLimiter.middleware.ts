import { ipKeyGenerator, rateLimit, type Options } from "express-rate-limit";
import { ApiResponse } from "../response/apiResponse";

const limiter = (minutes: number, max: number, message: string, options: Partial<Options> = {}) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    ...options,
    handler: (_req, res) => {
      res.status(429).json(ApiResponse.error(message, 429));
    },
  });

/** Generous because the editor autosaves. */
export const apiRateLimiter = limiter(5, 600, "Too many requests. Please slow down for a moment.");

/** Slows password guessing. Only failures count, so a classroom sharing one IP can still sign in. */
export const credentialRateLimiter = limiter(15, 20, "Too many attempts. Try again in a few minutes.", { skipSuccessfulRequests: true });

const perPerson: Partial<Options> = { keyGenerator: (req) => req.actor?.id ?? ipKeyGenerator(req.ip ?? "") };

/**
 * The first slows someone who keeps trying addresses that cannot be added. The second counts everything, because each
 * address gets an email, and because the answer tells whether it has an account.
 */
export const invitationRateLimiter = [
  limiter(15, 20, "Too many addresses that could not be added. Try again in a few minutes.", { ...perPerson, skipSuccessfulRequests: true }),
  limiter(60, 40, "You have added many people in a short time. Try again in an hour.", perPerson),
];

const AI_BUSY = "You have used AI a lot in a short time. Try again in a few minutes.";

/**
 * For every route that calls an AI provider. Mounted after the auth middleware, so that it counts per person.
 * The second limit is per address, because accounts are free to create. It leaves room for a classroom sharing one.
 */
export const aiRateLimiter = [limiter(15, 30, AI_BUSY, perPerson), limiter(15, 300, AI_BUSY)];
