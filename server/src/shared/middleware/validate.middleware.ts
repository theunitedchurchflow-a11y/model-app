import type { NextFunction, Request, Response } from "express";
import type { ZodError, ZodTypeAny } from "zod";
import { ApiResponse, type FieldError } from "../response/apiResponse";

const formatZodErrors = (error: ZodError): FieldError[] =>
  error.issues.slice(0, 20).map((i) => ({
    field: (["body", "query", "params"].includes(String(i.path[0])) ? i.path.slice(1) : i.path).join("."),
    message: i.message,
  }));

export const validate =
  (schema: ZodTypeAny) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse({ body: req.body ?? {}, query: req.query ?? {}, params: req.params ?? {} });
    if (!result.success) {
      res.status(422).json(ApiResponse.error("Validation failed", 422, formatZodErrors(result.error)));
      return;
    }
    req.validated = result.data;
    next();
  };
