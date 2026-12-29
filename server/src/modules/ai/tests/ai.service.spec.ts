import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AiProviderError, type AiProvider } from "../../../infrastructure/ai/aiProvider";
import { noCreditsError, type AiRequestError } from "../domain/aiErrors";
import type { AiCreditCharger } from "../domain/credits";
import { AiService } from "../services/ai.service";
import type { ResolvedCredential } from "../services/aiCredential.service";
import { person, reply, resolved, scriptedProvider, usageLog } from "./fakes";

const schema = z.object({ name: z.string().min(1) });
const request = { feature: "model_draft" as const, system: "s", prompt: "p", schema, schemaName: "x", jsonSchema: {} };
const good = reply('{"name":"Order"}');
const outOfQuota = () => new AiProviderError("account", "quota exceeded", 429);

function credits(over: Partial<AiCreditCharger> = {}) {
  const settle = vi.fn(async (tokens: number) => tokens);
  const charger: AiCreditCharger = { charge: vi.fn(async () => ({ settle })), statusFor: async () => ({ balance: 5 }), ...over };
  return { settle, charger };
}

function build(provider: AiProvider, { key = resolved() as ResolvedCredential | null, backups = [] as ResolvedCredential[], money = credits() } = {}) {
  const log = usageLog();
  const backupsFor = vi.fn(async () => backups);
  const keys = {
    resolveFor: async () => key,
    backupsFor,
    statusFor: async () => ({
      available: true,
      source: key?.source ?? null,
      provider: "openai" as const,
      providerLabel: "OpenAI",
      model: "main",
      storageReady: true,
      unreadable: false,
    }),
  };
  return { ai: new AiService(keys, log, () => provider, money.charger), log, money, backupsFor };
}

const failure = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error("expected a failure");
    },
    (e: AiRequestError) => e,
  );

afterEach(() => void vi.useRealTimers());

describe("AiService.generateJson", () => {
  it("returns checked data, logs one row and charges what was used", async () => {
    const { ai, log, money } = build(scriptedProvider({ main: [good] }).provider);
    const result = await ai.generateJson(person(), request);
    expect(result).toMatchObject({ data: { name: "Order" }, model: "main", source: "app", creditsCharged: 150, imagesIgnored: false });
    expect(log.rows).toMatchObject([{ status: "ok", inputTokens: 100, outputTokens: 50, superseded: false, keySource: "app", userId: "u1" }]);
    expect(money.settle).toHaveBeenCalledExactlyOnceWith(150);
  });

  it("says no key is saved, and logs nothing", async () => {
    const { ai, log } = build(scriptedProvider({}).provider, { key: null });
    expect(await failure(ai.generateJson(person(), request))).toMatchObject({ reason: "no_key", statusCode: 503 });
    expect(log.rows).toEqual([]);
  });

  it("does not call the provider when the balance is empty", async () => {
    const script = scriptedProvider({ main: [good] });
    const money = credits({
      charge: async () => {
        throw noCreditsError();
      },
    });
    const { ai } = build(script.provider, { money });
    expect(await failure(ai.generateJson(person(), request))).toMatchObject({ reason: "no_credits", statusCode: 402, data: { reason: "no_credits" } });
    expect(script.sent).toHaveLength(0);
  });

  it("never charges a personal key", async () => {
    const { ai, money } = build(scriptedProvider({ main: [good] }).provider, { key: resolved({ source: "user" }) });
    expect((await ai.generateJson(person(), request)).creditsCharged).toBe(0);
    expect(money.charger.charge).not.toHaveBeenCalled();
    expect((await ai.status(person())).credits).toBeNull();
  });

  it("sends a bad reply back once with what was wrong, and counts both", async () => {
    const script = scriptedProvider({ main: [reply("{}"), good] });
    const { ai, log } = build(script.provider);
    expect((await ai.generateJson(person(), request)).data).toEqual({ name: "Order" });
    expect(script.sent[1].prompt).toContain("name: Required");
    expect(log.rows).toMatchObject([{ status: "ok", inputTokens: 200, outputTokens: 100 }]);
  });

  it("gives up after a second bad reply: tokens logged, nothing charged, no backup tried", async () => {
    const script = scriptedProvider({ main: [reply("no"), reply("still no")], spare: [good] });
    const { ai, log, money } = build(script.provider, { backups: [resolved({ model: "spare" })] });
    expect(await failure(ai.generateJson(person(), request))).toMatchObject({ reason: "bad_output" });
    expect(log.rows).toMatchObject([{ status: "error", errorKind: "invalid_output", inputTokens: 200 }]);
    expect(money.settle).not.toHaveBeenCalled();
    expect(script.sent).toHaveLength(2);
  });

  it("uses a feature's own words for a reply it recognises", async () => {
    const { ai } = build(scriptedProvider({ main: [reply("{}"), reply("{}")] }).provider);
    const err = await failure(ai.generateJson(person(), { ...request, rejectionHints: [{ includes: "name:", message: "Say more." }] }));
    expect(err).toMatchObject({ message: "Say more.", reason: "bad_output" });
  });

  it("asks again without pictures when the model cannot see, and says so", async () => {
    const script = scriptedProvider({ main: [new AiProviderError("invalid_request", "no vision", 400), good] });
    const { ai } = build(script.provider);
    const result = await ai.generateJson(person(), { ...request, images: [{ mimeType: "image/png", data: "AAAA" }] });
    expect(result.imagesIgnored).toBe(true);
    expect(script.sent.map((r) => r.images?.length)).toEqual([1, 0]);
  });

  it("does not retry an invalid request that had no pictures", async () => {
    const script = scriptedProvider({ main: [new AiProviderError("invalid_request", "bad model", 404)] });
    const { ai } = build(script.provider);
    expect(await failure(ai.generateJson(person(), request))).toMatchObject({ reason: "model_rejected" });
    expect(script.sent).toHaveLength(1);
  });

  it("does not let a logging failure break the request", async () => {
    const { ai, log } = build(scriptedProvider({ main: [good] }).provider);
    log.record = async () => {
      throw new Error("database down");
    };
    expect((await ai.generateJson(person(), request)).data.name).toBe("Order");
  });

  it("never puts the key or the vendor's words in what the person sees", async () => {
    const { ai } = build(scriptedProvider({ main: [new AiProviderError("auth", "Incorrect API key provided: sk-secret-key-value", 401)] }).provider);
    const err = await failure(ai.generateJson(person(), request));
    expect(JSON.stringify([err.message, err.data, err.errors])).not.toMatch(/sk-secret|Incorrect/);
    expect(err.message).toContain("the app’s API key");
  });
});

describe("backup models", () => {
  const spare = resolved({ model: "spare" });

  it("moves on when the chosen model has run out, and charges once", async () => {
    const { ai, log, money } = build(scriptedProvider({ main: [outOfQuota()], spare: [good] }).provider, { backups: [spare] });
    expect((await ai.generateJson(person(), request)).model).toBe("spare");
    expect(log.rows).toMatchObject([
      { model: "main", status: "error", superseded: true, errorKind: "account" },
      { model: "spare", status: "ok", superseded: false },
    ]);
    expect(money.charger.charge).toHaveBeenCalledTimes(1);
    expect(money.settle).toHaveBeenCalledTimes(1);
  });

  it("does not move on when the key is wrong or the provider is down", async () => {
    for (const kind of ["auth", "unavailable", "refused", "truncated"] as const) {
      const { ai, backupsFor } = build(scriptedProvider({ main: [new AiProviderError(kind, "x")], spare: [good] }).provider, { backups: [spare] });
      await failure(ai.generateJson(person(), request));
      expect(backupsFor).not.toHaveBeenCalled();
    }
  });

  it("steps over a broken backup", async () => {
    const steps = { main: [outOfQuota()], broken: [new AiProviderError("invalid_request", "gone", 404)], spare: [good] };
    const { ai } = build(scriptedProvider(steps).provider, { backups: [resolved({ model: "broken" }), spare] });
    expect((await ai.generateJson(person(), request)).model).toBe("spare");
  });

  it("explains the chosen model's failure when every backup fails too", async () => {
    const steps = { main: [outOfQuota()], spare: [new AiProviderError("rate_limit", "slow down", 429)] };
    const { ai, log } = build(scriptedProvider(steps).provider, { backups: [spare] });
    const err = await failure(ai.generateJson(person(), request));
    expect(err.reason).toBe("provider_account");
    expect(err.message).toMatch(/“main”.*backup models/);
    expect(log.rows.map((r) => r.superseded)).toEqual([true, false]);
  });

  it("tries four at most", async () => {
    const names = ["a", "b", "c", "d", "e"];
    const script = scriptedProvider({ main: [outOfQuota()], ...Object.fromEntries(names.map((n) => [n, [outOfQuota()]])) });
    const { ai } = build(script.provider, { backups: names.map((model) => resolved({ model })) });
    await failure(ai.generateJson(person(), request));
    expect(script.sent.map((r) => r.model)).toEqual(["main", "a", "b", "c", "d"]);
  });

  it("starts on the backup while the chosen model rests, then returns to it", async () => {
    vi.useFakeTimers();
    const script = scriptedProvider({ main: [outOfQuota(), good], spare: [good, good] });
    const { ai } = build(script.provider, { backups: [spare] });
    await ai.generateJson(person(), request);
    await ai.generateJson(person(), request);
    vi.advanceTimersByTime(11 * 60_000);
    await ai.generateJson(person(), request);
    expect(script.sent.map((r) => r.model)).toEqual(["main", "spare", "spare", "main"]);
  });
});

describe("AiService.streamText", () => {
  const ask = { feature: "tutor" as const, system: "s".repeat(40), messages: [{ role: "user" as const, content: "q".repeat(40) }] };
  const streaming = (stream: AiProvider["stream"]): AiProvider => ({ ...scriptedProvider({}).provider, stream });

  it("uses the chat model and passes text on as it arrives", async () => {
    const seen: string[] = [];
    const provider = streaming(async (_k, r, onText) => {
      onText("Hel");
      onText("lo");
      return reply(`Hello from ${r.model}`);
    });
    const { ai } = build(provider, { key: resolved({ chatModel: "cheap" }) });
    expect(await ai.streamText(person(), ask, (t) => seen.push(t))).toMatchObject({ model: "cheap", text: "Hello from cheap" });
    expect(seen).toEqual(["Hel", "lo"]);
  });

  it("does not start over on a backup once text was shown", async () => {
    const provider = streaming(async (_k, _r, onText) => {
      onText("Half");
      throw outOfQuota();
    });
    const { ai, backupsFor, money } = build(provider, { backups: [resolved({ model: "spare" })] });
    expect(await failure(ai.streamText(person(), ask, () => {}))).toMatchObject({ reason: "provider_account" });
    expect(backupsFor).not.toHaveBeenCalled();
    expect(money.settle).not.toHaveBeenCalled();
  });

  it("charges an estimate when the person stops an answer halfway", async () => {
    const abort = new AbortController();
    const provider = streaming(async (_k, _r, onText) => {
      onText("12345678");
      abort.abort();
      throw new AiProviderError("unavailable", "aborted");
    });
    const { ai, log, money } = build(provider);
    expect((await ai.streamText(person(), { ...ask, signal: abort.signal }, () => {})).text).toBe("12345678");
    expect(money.settle).toHaveBeenCalledWith(22);
    expect(log.rows).toMatchObject([{ status: "ok", inputTokens: 20, outputTokens: 2 }]);
  });

  it("logs a stop before the first word as cancelled, and tries no backup", async () => {
    const abort = new AbortController();
    const provider = streaming(async () => {
      abort.abort();
      throw outOfQuota();
    });
    const { ai, log, money, backupsFor } = build(provider, { backups: [resolved({ model: "spare" })] });
    await failure(ai.streamText(person(), { ...ask, signal: abort.signal }, () => {}));
    expect(log.rows).toMatchObject([{ status: "error", errorKind: "cancelled" }]);
    expect(backupsFor).not.toHaveBeenCalled();
    expect(money.settle).not.toHaveBeenCalled();
  });
});
