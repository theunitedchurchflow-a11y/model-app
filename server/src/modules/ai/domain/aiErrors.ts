import { AI_PROVIDER_LABELS, AiProviderError, messageOf, type AiGenerateResult, type AiProviderId } from "../../../infrastructure/ai/aiProvider";
import { AppError } from "../../../shared/errors/AppError";

export type AiFailureReason =
  "no_key" | "no_credits" | "key_rejected" | "provider_account" | "model_rejected" | "busy" | "unreachable" | "refused" | "bad_output";

/** Whose key a request ran on: the person's own, or the app's shared one. */
export type AiKeySource = "user" | "app";

/** What the client sees. `data.reason` lets it react without reading the text. */
export class AiRequestError extends AppError {
  constructor(
    message: string,
    statusCode: number,
    public readonly reason: AiFailureReason,
    /** The vendor's own words. For server logs only. */
    public readonly provider?: { status?: number; message: string },
  ) {
    super(message, statusCode, [], { reason });
    this.name = "AiRequestError";
  }
}

export const noKeyError = () => new AiRequestError("AI is not set up yet. Add an API key in the AI settings to use it.", 503, "no_key");

export const noCreditsError = () =>
  new AiRequestError("You are out of AI tokens. Ask an admin for more, or add your own API key in the AI settings.", 402, "no_credits");

/** A reply arrived but cannot be used. It carries the counts, so that its tokens are still logged. */
export class UnusableReply extends Error {
  constructor(
    public readonly result: AiGenerateResult,
    public readonly error: AiRequestError,
  ) {
    super(error.message);
    this.name = "UnusableReply";
  }
}

interface FailureContext {
  provider: AiProviderId;
  model: string;
  source: AiKeySource;
}

export function toRequestError(err: unknown, { provider: id, model, source }: FailureContext): AiRequestError {
  if (err instanceof AiRequestError) return err;
  if (err instanceof UnusableReply) return err.error;

  const label = AI_PROVIDER_LABELS[id];
  const whose = source === "user" ? "your" : "the app’s";
  const known = err instanceof AiProviderError ? err : null;
  const provider = { ...(known?.status ? { status: known.status } : {}), message: (known?.detail ?? messageOf(err)).slice(0, 600) };
  const fail = (message: string, status: number, reason: AiFailureReason) => new AiRequestError(message, status, reason, provider);

  switch (known?.kind) {
    case "auth":
      return fail(`${label} rejected ${whose} API key. It may have been revoked or run out of credit.`, 502, "key_rejected");
    case "account":
      return fail(
        `${label} refused this because of the account behind ${whose} API key: the model “${model}” may need a subscription or a higher plan, or the quota or balance has run out. Check the account with ${label}, or choose another model.`,
        502,
        "provider_account",
      );
    case "rate_limit":
      return fail(`${label} is limiting requests on ${whose} API key right now. Try again in a minute.`, 503, "busy");
    case "invalid_request":
      return fail(`${label} could not run this with the model “${model}”. Choose another model in the AI settings.`, 502, "model_rejected");
    case "refused":
      return fail("The AI declined to respond to this content.", 422, "refused");
    case "truncated":
      return fail("The AI’s answer was cut off before it finished. Try again.", 502, "bad_output");
    default:
      return fail(`${label} did not respond. Try again in a moment.`, 502, "unreachable");
  }
}

export const unexpectedFormat = (model: string) =>
  new AiRequestError(
    `The AI returned an answer in an unexpected format. Try again, or choose another model in the AI settings: “${model}” may not be able to write this kind of draft.`,
    502,
    "bad_output",
  );
