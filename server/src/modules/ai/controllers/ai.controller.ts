import type { Request, Response } from "express";
import { AppError } from "../../../shared/errors/AppError";
import { input } from "../../../shared/http/request";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { AiService } from "../services/ai.service";
import { askSchema } from "../validators/ai.schema";

export class AiController {
  static status(_req: Request, res: Response): void {
    res.json(ApiResponse.ok("AI status", AiService.Instance.status()));
  }

  /** Server-sent events: `delta` { text }, then `done` or `error` { message }. A failure before the first word is ordinary JSON. */
  static async ask(req: Request, res: Response): Promise<void> {
    const { body } = input(req, askSchema);
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) abort.abort();
    });

    let streaming = false;
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const open = () => {
      if (streaming) return;
      streaming = true;
      res.status(200).set({
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
    };

    try {
      await AiService.Instance.ask(
        body,
        (text) => {
          open();
          send("delta", { text });
        },
        abort.signal,
      );
      if (abort.signal.aborted) return;
      open();
      send("done", {});
    } catch (err) {
      if (!streaming) throw err;
      send("error", { message: err instanceof AppError ? err.message : "The answer was interrupted. Try asking again." });
    }
    res.end();
  }
}
