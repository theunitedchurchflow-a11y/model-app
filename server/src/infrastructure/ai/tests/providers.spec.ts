import { afterEach, describe, expect, it, vi } from "vitest";
import * as anthropic from "../anthropicProvider";
import { kindFromStatus } from "../aiProvider";
import * as gemini from "../geminiProvider";
import * as ollama from "../ollamaProvider";
import * as openai from "../openaiProvider";
import { checkServerAddress } from "../serverAddress";

afterEach(() => vi.unstubAllGlobals());

const png = { mimeType: "image/png" as const, data: "AAAA" };
const pdf = { mimeType: "application/pdf" as const, data: "BBBB", name: "plan.pdf" };

describe("error kinds", () => {
  it("puts account trouble before the status", () => {
    expect(kindFromStatus(403, "This model needs a subscription")).toBe("account");
    expect(kindFromStatus(429, "You exceeded your current quota")).toBe("account");
    expect([401, 403, 429, 404, 408, 500, undefined].map((s) => kindFromStatus(s, "x"))).toEqual([
      "auth",
      "auth",
      "rate_limit",
      "invalid_request",
      "unavailable",
      "unavailable",
      "unavailable",
    ]);
  });
});

describe("attachments", () => {
  it("have each vendor's shape", () => {
    expect(anthropic.userContent("p", [png, pdf]).map((b) => b.type)).toEqual(["image", "document", "text"]);
    expect(openai.userContent("p", [png, pdf]).map((b) => b.type)).toEqual(["text", "image_url", "file"]);
    expect(gemini.userParts("p", [pdf])[1]).toEqual({ inlineData: { mimeType: "application/pdf", data: "BBBB" } });
  });
});

describe("endings", () => {
  it("tells a refusal and a cut-off answer from a good one", () => {
    const usage = { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4 } as never;
    const message = (stop_reason: "end_turn" | "refusal" | "max_tokens") => ({
      stop_reason,
      usage,
      content: [{ type: "text", text: "hi", citations: null }] as never,
    });
    expect(anthropic.resultOf(message("end_turn"))).toEqual({ text: "hi", inputTokens: 8, outputTokens: 2 });
    expect(() => anthropic.resultOf(message("refusal"))).toThrow(expect.objectContaining({ kind: "refused" }));
    expect(() => anthropic.resultOf(message("max_tokens"))).toThrow(expect.objectContaining({ kind: "truncated" }));
    expect(() => openai.checkFinish("length")).toThrow(expect.objectContaining({ kind: "truncated" }));
    expect(() => openai.checkFinish("stop", "no")).toThrow(expect.objectContaining({ kind: "refused" }));
    expect(() => gemini.checkResponse({ candidates: [{ finishReason: "SAFETY" as never }] })).toThrow(expect.objectContaining({ kind: "refused" }));
  });
});

describe("Anthropic schemas", () => {
  it("lose the limits Anthropic refuses, and keep a property that shares a limit's name", () => {
    const schema = {
      type: "object",
      properties: { maxItems: { type: "integer", minimum: 1 }, list: { type: "array", maxItems: 3, items: { type: "string", maxLength: 5 } } },
    };
    expect(anthropic.supportedSchema(schema)).toEqual({
      type: "object",
      properties: { maxItems: { type: "integer" }, list: { type: "array", items: { type: "string" } } },
    });
  });
});

describe("Gemini thinking", () => {
  it("is turned down only where the model is known to take it", () => {
    expect(gemini.thinkingFor("gemini-2.5-flash", "low")).toEqual({ thinkingBudget: 1024 });
    expect(gemini.thinkingFor("gemini-3-pro", "low")).toBeDefined();
    expect(gemini.thinkingFor("gemini-2.0-flash", "low")).toBeUndefined();
    expect(gemini.thinkingFor("gemini-3-pro", undefined)).toBeUndefined();
  });
});

describe("Ollama", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("asks for a longer window when the prompt needs one", () => {
    expect(ollama.contextFor(100, 100)).toBeUndefined();
    expect(ollama.contextFor(30_000, 2000)).toBe(12_288);
    expect(ollama.contextFor(900_000, 2000)).toBe(32_768);
  });

  it("refuses redirects", async () => {
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => json({ models: [] }));
    vi.stubGlobal("fetch", fetch);
    await ollama.ollamaProvider.listModels("", "http://localhost:11434");
    expect(fetch.mock.calls.every(([, init]) => init?.redirect === "error")).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("checks a cloud key with a call that needs one, because the list is public", async () => {
    vi.stubGlobal("fetch", async (url: unknown) =>
      String(url).endsWith("/api/chat") ? json({ error: "Unauthorized" }, 401) : json({ models: [{ name: "m" }] }),
    );
    await expect(ollama.ollamaProvider.listModels("wrong")).rejects.toMatchObject({ kind: "auth" });
    vi.stubGlobal("fetch", async (url: unknown) =>
      String(url).endsWith("/api/chat") ? json({ error: "model not found" }, 404) : json({ models: [{ name: "m" }] }),
    );
    expect(await ollama.ollamaProvider.listModels("right")).toEqual([{ id: "m", label: "m" }]);
  });

  it("says it cannot read a PDF", async () => {
    const request = { model: "m", system: "s", prompt: "p", images: [pdf], schemaName: "x", jsonSchema: {}, maxOutputTokens: 10 };
    await expect(ollama.ollamaProvider.generate("", request)).rejects.toMatchObject({ kind: "invalid_request" });
  });
});

describe("server addresses", () => {
  it("keeps production off private networks, however they are spelled", () => {
    const bad = [
      "https://127.0.0.1",
      "https://2130706433",
      "https://0x7f.1",
      "https://localhost.",
      "https://a.internal",
      "https://[::ffff:10.0.0.1]",
      "http://ollama.com",
      "ftp://x",
    ];
    for (const url of bad) expect(checkServerAddress(url, false), url).toHaveProperty("problem");
    expect(checkServerAddress(" https://ollama.com/ ", false)).toEqual({ url: "https://ollama.com" });
    expect(checkServerAddress("https://user:pw@ollama.com", true)).toHaveProperty("problem");
  });
});
