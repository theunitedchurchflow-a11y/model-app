import type { Request, Response } from "express";
import { AppError } from "../../../shared/errors/AppError";
import { actorOf, input } from "../../../shared/http/request";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { AiService } from "../services/ai.service";
import { DesignReviewService } from "../services/designReview.service";
import { ModelDraftService } from "../services/modelDraft.service";
import { TutorService } from "../services/tutor.service";
import { UserStoriesService } from "../services/userStories.service";
import { askSchema, designReviewBodySchema, modelDraftBodySchema, statusSchema, userStoriesBodySchema } from "../validators/ai.schema";

/** Aborts when the browser goes away, so that nobody pays for an answer that no one will read. */
function abortOnClose(res: Response): AbortSignal {
  const abort = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abort.abort();
  });
  return abort.signal;
}

export class AiController {
  static async status(req: Request, res: Response): Promise<void> {
    const { query } = input(req, statusSchema);
    res.json(ApiResponse.ok("AI status", await AiService.Instance.status(actorOf(req), query.feature)));
  }

  static async modelDraft(req: Request, res: Response): Promise<void> {
    const { body } = input(req, modelDraftBodySchema);
    res.json(ApiResponse.ok("Draft written", await ModelDraftService.Instance.draft(actorOf(req), body, abortOnClose(res))));
  }

  static async designReview(req: Request, res: Response): Promise<void> {
    const { body } = input(req, designReviewBodySchema);
    res.json(ApiResponse.ok("Design reviewed", await DesignReviewService.Instance.review(actorOf(req), body, abortOnClose(res))));
  }

  static async userStories(req: Request, res: Response): Promise<void> {
    const { body } = input(req, userStoriesBodySchema);
    res.json(ApiResponse.ok("Stories written", await UserStoriesService.Instance.write(actorOf(req), body, abortOnClose(res))));
  }

  /** Server-sent events: `delta` { text }, then `done` { model } or `error` { message, reason }. A failure before the first word is ordinary JSON. */
  static async ask(req: Request, res: Response): Promise<void> {
    const { body } = input(req, askSchema);
    const signal = abortOnClose(res);
    let streaming = false;
    const send = (event: string, data: unknown) => {
      if (!streaming) {
        streaming = true;
        res.status(200).set({
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        });
        res.flushHeaders();
      }
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      // The compression middleware would otherwise hold small pieces back.
      (res as Response & { flush?: () => void }).flush?.();
    };

    try {
      const { model } = await TutorService.Instance.ask(actorOf(req), body, (text) => send("delta", { text }), signal);
      if (signal.aborted) return;
      send("done", { model });
    } catch (err) {
      if (signal.aborted) return;
      if (!streaming) throw err;
      send("error", err instanceof AppError ? { message: err.message, ...err.data } : { message: "The answer was interrupted. Try asking again." });
    }
    res.end();
  }
}
