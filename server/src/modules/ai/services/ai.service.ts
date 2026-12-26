import type { z } from "zod";
import {
  AiProviderError,
  type AiChatMessage,
  type AiGenerateResult,
  type AiImage,
  type AiProvider,
  type AiProviderId,
} from "../../../infrastructure/ai/aiProvider";
import { providerFor, type AiProviderResolver } from "../../../infrastructure/ai/providers";
import { logger } from "../../../infrastructure/logger/logger";
import type { Actor } from "../../../shared/http/request";
import { noKeyError, toRequestError, unexpectedFormat, UnusableReply, AiRequestError, type AiKeySource } from "../domain/aiErrors";
import type { AiCreditCharger } from "../domain/credits";
import type { AiFeature } from "../domain/features";
import { describeRejection } from "../domain/lenient";
import { parseJson } from "../domain/parseJson";
import type { AiStatusDTO } from "../dto/ai.dto";
import { AiUsageRepository } from "../repositories/aiUsage.repository";
import { AiCredentialService, type ResolvedCredential } from "./aiCredential.service";
import { AiCreditService } from "./aiCredit.service";

interface AiRequestBase {
  feature: AiFeature;
  system: string;
  maxOutputTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface GenerateJsonRequest<T> extends AiRequestBase {
  prompt: string;
  images?: AiImage[];
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  reasoning?: "low";
  /** A feature's own words for a reply that failed, matched against what was wrong with it. */
  rejectionHints?: { includes: string; message: string }[];
}

export interface StreamTextRequest extends AiRequestBase {
  messages: AiChatMessage[];
}

interface Answered {
  /** The model that answered, which may be a backup. */
  provider: AiProviderId;
  model: string;
  source: AiKeySource;
  creditsCharged: number;
}
export type GenerateJsonResult<T> = Answered & { data: T; imagesIgnored: boolean };
export type StreamTextResult = Answered & { text: string };

interface AttemptOptions {
  feature: AiFeature;
  isChat: boolean;
  signal?: AbortSignal | undefined;
  /** False once part of an answer has reached the person: another model cannot start over then. */
  canStartOver?: () => boolean;
}
type Target = Pick<ResolvedCredential, "apiKey" | "model"> & { server: { baseUrl?: string } };
type ProviderCall<R> = (provider: AiProvider, target: Target) => Promise<{ value: R; usage: AiGenerateResult }>;

const DEFAULT_JSON_TOKENS = 16_000;
const DEFAULT_CHAT_TOKENS = 8_000;
const MAX_BACKUPS = 4;
const COOL_OFF_MS = { account: 10 * 60_000, rate_limit: 60_000 };

type LimitError = AiProviderError & { kind: keyof typeof COOL_OFF_MS };
const isLimit = (err: unknown): err is LimitError => err instanceof AiProviderError && err.kind in COOL_OFF_MS;
/** One broken backup must not stop the ones after it. On the chosen model the same failure is reported at once. */
const isBrokenBackup = (err: unknown) => err instanceof AiProviderError && (err.kind === "auth" || err.kind === "invalid_request");
const slotOf = (c: ResolvedCredential) => `${c.keyId}:${c.model}`;
/** Used only when an answer is stopped halfway, because the provider then reports nothing. */
const roughTokens = (chars: number) => Math.ceil(chars / 4);

/** The only thing feature code calls. Features never see a vendor's SDK, a key, or a vendor's error. */
export class AiService {
  static Instance = new AiService();
  /** When a model that hit its limit is worth asking first again. Kept in memory: losing it costs one refused call. */
  private readonly coolingUntil = new Map<string, number>();

  constructor(
    private readonly credentials: Pick<AiCredentialService, "resolveFor" | "backupsFor" | "statusFor"> = AiCredentialService.Instance,
    private readonly usage: Pick<AiUsageRepository, "record"> = AiUsageRepository.Instance,
    private readonly providers: AiProviderResolver = providerFor,
    private readonly credits: AiCreditCharger = AiCreditService.Instance,
  ) {}

  async status(actor: Actor, feature?: AiFeature): Promise<AiStatusDTO> {
    const key = await this.credentials.statusFor(actor, feature);
    return { ...key, credits: key.source === "app" ? await this.credits.statusFor(actor) : null };
  }

  /** Asks for JSON that fits `schema`. A reply that does not fit is sent back once with what was wrong. */
  async generateJson<T>(actor: Actor, req: GenerateJsonRequest<T>): Promise<GenerateJsonResult<T>> {
    let imagesIgnored = false;
    const { value, ...answered } = await this.attempt<T>(
      actor,
      { feature: req.feature, isChat: false, signal: req.signal },
      async (provider, { apiKey, model, server }) => {
        let images = req.images ?? [];
        imagesIgnored = false; // a backup may see what the last model could not
        const send = (prompt: string) =>
          provider.generate(apiKey, {
            model,
            ...server,
            system: req.system,
            prompt,
            images,
            schemaName: req.schemaName,
            jsonSchema: req.jsonSchema,
            maxOutputTokens: req.maxOutputTokens ?? DEFAULT_JSON_TOKENS,
            timeoutMs: req.timeoutMs,
            reasoning: req.reasoning,
            signal: req.signal,
          });
        const ask = async (prompt: string) => {
          try {
            return await send(prompt);
          } catch (err) {
            const cannotSee =
              err instanceof AiProviderError && (err.kind === "invalid_request" || /image|vision|multimodal|modalit|pdf|document/i.test(err.detail));
            if (images.length === 0 || !cannotSee) throw err;
            images = [];
            imagesIgnored = true;
            return send(prompt);
          }
        };
        const check = (reply: AiGenerateResult) => {
          const json = parseJson(reply.text);
          const parsed = req.schema.safeParse(json);
          return parsed.success ? { data: parsed.data, problem: null } : { data: null, problem: describeRejection(json, parsed.error) };
        };

        let usage = await ask(req.prompt);
        let checked = check(usage);
        if (checked.problem !== null) {
          const again = await ask(
            `${req.prompt}\n\nYour previous reply could not be used because ${checked.problem}. Reply again with only the JSON object, with every field present.`,
          );
          // Both replies were paid for.
          usage = { text: again.text, inputTokens: usage.inputTokens + again.inputTokens, outputTokens: usage.outputTokens + again.outputTokens };
          checked = check(again);
        }
        const { problem } = checked;
        if (problem !== null) {
          logger.debug({ feature: req.feature, model, problem }, "ai reply rejected");
          const hint = req.rejectionHints?.find((h) => problem.includes(h.includes));
          throw new UnusableReply(usage, hint ? new AiRequestError(hint.message, 502, "bad_output") : unexpectedFormat(model));
        }
        return { value: checked.data as T, usage };
      },
    );
    return { data: value, imagesIgnored, ...answered };
  }

  async streamText(actor: Actor, req: StreamTextRequest, onText: (delta: string) => void): Promise<StreamTextResult> {
    let text = "";
    const options = { feature: req.feature, isChat: true, signal: req.signal, canStartOver: () => text === "" };
    const { value, ...answered } = await this.attempt<string>(actor, options, async (provider, { apiKey, model, server }) => {
      try {
        const usage = await provider.stream(
          apiKey,
          {
            model,
            ...server,
            system: req.system,
            messages: req.messages,
            maxOutputTokens: req.maxOutputTokens ?? DEFAULT_CHAT_TOKENS,
            timeoutMs: req.timeoutMs,
            signal: req.signal,
          },
          (delta) => {
            text += delta;
            onText(delta);
          },
        );
        return { value: usage.text, usage };
      } catch (err) {
        if (!req.signal?.aborted || text === "") throw err;
        // Stopped by the person after some of it arrived. That part was delivered and paid for, so it counts, by estimate.
        const sent = req.system.length + req.messages.reduce((n, m) => n + m.content.length, 0);
        return { value: text, usage: { text, inputTokens: roughTokens(sent), outputTokens: roughTokens(text.length) } };
      }
    });
    return { text: value, ...answered };
  }

  /** What every request goes through: choose a key, check the balance, call, fall back, log, charge. */
  private async attempt<R>(
    actor: Actor,
    { feature, isChat, signal, canStartOver = () => true }: AttemptOptions,
    call: ProviderCall<R>,
  ): Promise<Answered & { value: R }> {
    const resolved = await this.credentials.resolveFor(actor, feature);
    if (!resolved) throw noKeyError();
    const chosen: ResolvedCredential = { ...resolved, model: (isChat && resolved.chatModel) || resolved.model };
    // Checked once per request. Backups belong to the same owner, so whoever pays stays the same.
    const charge = chosen.source === "app" ? await this.credits.charge(actor, feature) : null;

    const loadBackups = async () => (await this.credentials.backupsFor(actor, chosen)).filter((b) => !this.isCooling(b)).slice(0, MAX_BACKUPS);
    const startOnBackup = this.isCooling(chosen);
    const queue = startOnBackup ? [...(await loadBackups()), chosen] : [chosen];
    let chosenError: unknown;

    for (let i = 0; ; i++) {
      const current = queue[i];
      const { provider, model, source, keyId, apiKey, baseUrl } = current;
      const startedAt = Date.now();
      const log = (status: "ok" | "error", counts: AiGenerateResult | null, errorKind: string | null, superseded: boolean) =>
        this.usage
          .record({
            userId: actor.id,
            keySource: source,
            credentialId: keyId,
            provider,
            model,
            feature,
            inputTokens: counts?.inputTokens ?? 0,
            outputTokens: counts?.outputTokens ?? 0,
            status,
            errorKind,
            superseded,
            durationMs: Date.now() - startedAt,
          })
          // Bookkeeping never fails the request it describes.
          .catch((err: unknown) => logger.error({ err }, "ai usage could not be logged"));

      try {
        const { value, usage } = await call(this.providers(provider), { apiKey, model, server: baseUrl ? { baseUrl } : {} });
        this.coolingUntil.delete(slotOf(current));
        await log("ok", usage, null, false);
        const creditsCharged = (await charge?.settle(usage.inputTokens + usage.outputTokens)) ?? 0;
        return { value, provider, model, source, creditsCharged };
      } catch (err) {
        const isChosen = current === chosen;
        if (isChosen) chosenError = err;
        if (isLimit(err)) this.coolingUntil.set(slotOf(current), Date.now() + COOL_OFF_MS[err.kind]);

        const mayMoveOn = !signal?.aborted && canStartOver() && (isLimit(err) || (!isChosen && isBrokenBackup(err)));
        if (mayMoveOn && isChosen && !startOnBackup) queue.push(...(await loadBackups()));
        const next = mayMoveOn ? queue[i + 1] : undefined;

        const errorKind = signal?.aborted
          ? "cancelled"
          : err instanceof UnusableReply
            ? "invalid_output"
            : err instanceof AiProviderError
              ? err.kind
              : "unknown";
        await log("error", err instanceof UnusableReply ? err.result : null, errorKind, next !== undefined);
        const details = { feature, userId: actor.id, keyId, source, provider, model, kind: errorKind };
        if (next) {
          logger.warn({ ...details, next: { provider: next.provider, model: next.model } }, "ai model has run out; trying a backup");
          continue;
        }
        // The person chose one model, so say why that one failed and not the last backup.
        const explained = mayMoveOn && chosenError !== undefined ? toRequestError(chosenError, chosen) : toRequestError(err, current);
        const failure =
          mayMoveOn && queue.length > 1
            ? new AiRequestError(
                `${explained.message} The backup models you starred couldn’t run it either.`,
                explained.statusCode,
                explained.reason,
                explained.provider,
              )
            : explained;
        // Some vendors repeat the key in their error.
        const detail = apiKey ? failure.provider?.message.replaceAll(apiKey, "[key]") : failure.provider?.message;
        logger.warn({ ...details, reason: failure.reason, vendorStatus: failure.provider?.status, detail }, "ai request failed");
        throw failure;
      }
    }
  }

  private isCooling(c: ResolvedCredential): boolean {
    return (this.coolingUntil.get(slotOf(c)) ?? 0) > Date.now();
  }
}
