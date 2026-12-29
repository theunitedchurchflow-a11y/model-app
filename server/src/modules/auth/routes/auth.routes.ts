import { Router } from "express";
import { credentialRateLimiter } from "../../../shared/middleware/rateLimiter.middleware";
import { validate } from "../../../shared/middleware/validate.middleware";
import { AuthController as A } from "../controllers/auth.controller";
import * as s from "../validators/auth.schema";

/** Mounted before the auth middleware. Besides these, only health and the preview of an invitation work without a session. */
export const publicAuthRoutes = Router();
publicAuthRoutes.post("/auth/register", credentialRateLimiter, validate(s.registerSchema), A.register);
publicAuthRoutes.post("/auth/login", credentialRateLimiter, validate(s.loginSchema), A.login);

export const authRoutes = Router();
authRoutes.get("/auth/me", A.me);
authRoutes.post("/auth/logout", A.logout);
authRoutes.post("/auth/password", credentialRateLimiter, validate(s.changePasswordSchema), A.changePassword);
