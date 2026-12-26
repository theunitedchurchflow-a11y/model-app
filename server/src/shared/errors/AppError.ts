import type { FieldError } from "../response/apiResponse";

export class AppError extends Error {
  constructor(
    public readonly message: string,
    public readonly statusCode = 400,
    public readonly errors: unknown[] = [],
    /** Sent to the client as `data`, for failures it has to tell apart. */
    public readonly data: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = "AppError";
  }

  static badRequest = (message: string, errors?: unknown[]) => new AppError(message, 400, errors);
  static unauthorised = (message = "Unauthorised") => new AppError(message, 401);
  static notFound = (message = "Not found") => new AppError(message, 404);
  static conflict = (message: string, errors?: unknown[]) => new AppError(message, 409, errors);
  static unprocessable = (message: string, errors?: FieldError[]) => new AppError(message, 422, errors);
  static tooMany = (message: string) => new AppError(message, 429);
  static badGateway = (message: string) => new AppError(message, 502);
  static unavailable = (message: string) => new AppError(message, 503);
}
