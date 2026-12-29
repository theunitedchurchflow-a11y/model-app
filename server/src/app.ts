import { randomUUID } from "node:crypto";
import compression from "compression";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { BODY_LIMIT } from "./config/constants";
import { env } from "./config/env";
import { logger } from "./infrastructure/logger/logger";
import { aiRoutes } from "./modules/ai/routes/ai.routes";
import { authRoutes, publicAuthRoutes } from "./modules/auth/routes/auth.routes";
import { healthRoutes } from "./modules/health/routes/health.routes";
import { progressRoutes } from "./modules/progress/routes/progress.routes";
import { projectRoutes, publicInvitationRoutes } from "./modules/projects/routes/project.routes";
import { authMiddleware } from "./shared/middleware/auth.middleware";
import { globalErrorHandler, notFoundHandler } from "./shared/middleware/errorHandler.middleware";
import { apiRateLimiter } from "./shared/middleware/rateLimiter.middleware";

export function createApp(): Express {
  const app = express();
  app.set("trust proxy", 1); // Render's proxy, so rate limits see the real IP

  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url?.endsWith("/health") ?? false },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : env.isProduction ? "info" : "debug"),
      serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: env.corsOrigins, credentials: false, exposedHeaders: ["X-Request-Id"] }));
  app.use(compression());
  app.use(express.json({ limit: BODY_LIMIT }));

  app.use(env.apiPrefix, healthRoutes); // public, and outside the limiter so Render's probe is never refused
  app.use(env.apiPrefix, apiRateLimiter);
  app.use(env.apiPrefix, publicAuthRoutes);
  app.use(env.apiPrefix, publicInvitationRoutes);
  app.use(env.apiPrefix, authMiddleware); // the one place the caller is resolved
  for (const routes of [authRoutes, projectRoutes, progressRoutes, aiRoutes]) app.use(env.apiPrefix, routes);

  app.use(notFoundHandler);
  app.use(globalErrorHandler);
  return app;
}
