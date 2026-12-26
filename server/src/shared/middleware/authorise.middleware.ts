import type { NextFunction, Request, Response } from "express";
import { assertCan, type Permission } from "../../config/permissions";
import { actorOf } from "../http/request";

export const authorise =
  (permission: Permission) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    assertCan(actorOf(req), permission);
    next();
  };
