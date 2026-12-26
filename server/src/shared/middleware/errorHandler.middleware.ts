import type { NextFunction, Request, Response } from "express";
import { logger } from "../../infrastructure/logger/logger";
import { AppError } from "../errors/AppError";
import { ApiResponse } from "../response/apiResponse";

const UNAVAILABLE = new Set(["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "57P01", "53300", "08006", "08001"]);

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json(ApiResponse.error("Route not found", 404));
}

export function globalErrorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }
  const send = (status: number, message: string, errors: unknown[] = []) => res.status(status).json(ApiResponse.error(message, status, errors));
  const e = err as { type?: string; code?: string; driverError?: { code?: string } };
  const code = e.driverError?.code ?? e.code;

  if (err instanceof AppError) return void res.status(err.statusCode).json(ApiResponse.error(err.message, err.statusCode, err.errors, err.data));
  if (e.type === "entity.parse.failed") return void send(400, "Malformed JSON body");
  if (e.type === "entity.too.large") return void send(413, "This is too large for the server to accept");
  if (code === "23505") return void send(409, "This record already exists");
  if (code === "23503") return void send(422, "A referenced record does not exist");
  if (code && UNAVAILABLE.has(code)) {
    logger.error({ err, requestId: req.id }, "database unavailable");
    res.set("Retry-After", "30");
    return void send(503, "The service is temporarily unavailable. Please try again shortly.");
  }
  logger.error({ err, requestId: req.id }, "unhandled error");
  send(500, "Internal server error");
}
