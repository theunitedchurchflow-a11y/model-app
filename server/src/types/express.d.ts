import type { Actor } from "../shared/http/request";

declare global {
  namespace Express {
    interface Request {
      validated?: unknown;
      actor?: Actor;
    }
  }
}

export {};
