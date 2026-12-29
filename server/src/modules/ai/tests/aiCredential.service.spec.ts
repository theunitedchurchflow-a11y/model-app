import { beforeEach, describe, expect, it, vi } from "vitest";
import { AiProviderError, type AiProvider } from "../../../infrastructure/ai/aiProvider";
import { logger } from "../../../infrastructure/logger/logger";
import { open, seal } from "../../../shared/utils/secretBox";
import type { AiCredential } from "../entities/aiCredential.entity";
import type { AiCredentialRepository, AiKeyOwner } from "../repositories/aiCredential.repository";
import { AiCredentialService } from "../services/aiCredential.service";
import { person, storedKey } from "./fakes";

const SECRET = "x".repeat(40);
const KEY = "sk-live-1234567890";
const contextOf = (owner: AiKeyOwner, provider = "openai") => `relatedb:${owner ?? "app"}:${provider}`;
const sealedFor = (owner: AiKeyOwner, key = KEY, provider = "openai") => seal(key, SECRET, contextOf(owner, provider));

/** Keeps rows in memory, with the owner check of the real repository. */
function memory(rows: AiCredential[]) {
  const mine = (owner: AiKeyOwner) => rows.filter((r) => r.userId === owner);
  return {
    rows,
    listFor: async (owner: AiKeyOwner) => mine(owner),
    findFor: async (owner: AiKeyOwner, id: string) => mine(owner).find((r) => r.id === id) ?? null,
    add: async (owner: AiKeyOwner, values: object, makeActive: boolean) => {
      const row = storedKey({ id: `k${rows.length + 1}`, ...values, userId: owner, isActive: makeActive || mine(owner).length === 0 });
      rows.push(row);
      return row;
    },
    change: async (owner: AiKeyOwner, id: string, values: object) => {
      const row = mine(owner).find((r) => r.id === id);
      return row ? Object.assign(row, values) : null;
    },
    activate: vi.fn(async () => {}),
    retire: vi.fn(async () => {}),
    pinFeature: vi.fn(async () => {}),
  };
}

const listModels = vi.fn<AiProvider["listModels"]>();
const provider = { id: "openai", listModels } as unknown as AiProvider;
const byKeyAndModel = vi.fn(async (_ids: string[], _since: Date) => []);

function build(rows: AiCredential[] = [], { configured = true, allowPrivate = false } = {}) {
  const repo = memory(rows);
  const service = new AiCredentialService(
    repo as unknown as AiCredentialRepository,
    { byKeyAndModel },
    () => provider,
    { configured, keysSecret: configured ? SECRET : "" },
    allowPrivate,
  );
  return { repo, service };
}
const newKey = { provider: "openai" as const, apiKey: KEY, model: "gpt-x", name: null, chatModel: null, baseUrl: null, makeActive: false };

beforeEach(() => {
  listModels.mockReset().mockResolvedValue([{ id: "gpt-5-mini", label: "gpt-5-mini" }]);
  byKeyAndModel.mockClear();
});

describe("saving a key", () => {
  it("checks it, seals it for its owner, and never returns or logs it", async () => {
    const info = vi.spyOn(logger, "info");
    const { repo, service } = build();
    const saved = await service.add(person("u1"), "own", newKey);
    expect(listModels).toHaveBeenCalledWith(KEY, undefined);
    expect(JSON.stringify([saved, info.mock.calls])).not.toContain(KEY);
    expect(saved).toMatchObject({ keyLast4: "7890", isActive: true });
    expect(saved).not.toHaveProperty("keyCiphertext");
    expect(repo.rows[0].keyCiphertext).not.toContain(KEY);
    expect(open(repo.rows[0].keyCiphertext, SECRET, contextOf("u1"))).toBe(KEY);
    info.mockRestore();
  });

  it("does not save a key that the provider refuses", async () => {
    listModels.mockRejectedValue(new AiProviderError("auth", `bad key ${KEY}`, 401));
    const warn = vi.spyOn(logger, "warn");
    const { repo, service } = build();
    await expect(service.add(person(), "own", newKey)).rejects.toMatchObject({ statusCode: 422, errors: [{ field: "apiKey" }] });
    expect(repo.rows).toHaveLength(0);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(KEY);
    warn.mockRestore();
  });

  it("refuses a cut-off key without asking the provider", async () => {
    await expect(build().service.add(person(), "own", { ...newKey, apiKey: "sk-1" })).rejects.toMatchObject({ statusCode: 422 });
    expect(listModels).not.toHaveBeenCalled();
  });

  it("refuses when the server cannot seal keys", async () => {
    await expect(build([], { configured: false }).service.add(person(), "own", newKey)).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe("whose keys", () => {
  it("lets only an admin touch the app's keys", async () => {
    const { service } = build([storedKey({ id: "k1", keyCiphertext: sealedFor(null) })]);
    await expect(service.list(person("u1"), "app")).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.remove(person("u1"), "app", "k1")).rejects.toMatchObject({ statusCode: 403 });
    expect((await service.list(person("boss", true), "app")).keys).toHaveLength(1);
  });

  it("finds nothing under someone else's id", async () => {
    const { service, repo } = build([storedKey({ id: "k1", userId: "u2", keyCiphertext: sealedFor("u2") })]);
    const u1 = person("u1");
    await expect(service.remove(u1, "own", "k1")).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.setModel(u1, "own", "k1", "x")).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.savedModels(u1, "own", "k1", { baseUrl: undefined })).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.setFeatureModel(u1, "own", "tutor", { keyId: "k1", model: "x" })).rejects.toMatchObject({ statusCode: 422 });
    expect(repo.retire).not.toHaveBeenCalled();
    expect(await service.keyUsage(u1, "own", new Date())).toEqual([]);
  });
});

describe("resolveFor", () => {
  const app = storedKey({ id: "app", model: "app-model", keyCiphertext: sealedFor(null) });

  it("prefers the person's own key", async () => {
    const own = storedKey({ id: "own", userId: "u1", model: "mine", keyCiphertext: sealedFor("u1") });
    const { service } = build([app, own]);
    expect(await service.resolveFor(person("u1"))).toMatchObject({ keyId: "own", source: "user", apiKey: KEY });
    expect(await service.resolveFor(person("u2"))).toMatchObject({ keyId: "app", source: "app" });
  });

  it("uses a feature's pinned model, and drops the chat model with it", async () => {
    const pinned = storedKey({ id: "p", isActive: false, chatModel: "chat", featureModels: { tutor: "small" }, keyCiphertext: sealedFor(null) });
    const { service } = build([app, pinned]);
    expect(await service.resolveFor(person(), "tutor")).toMatchObject({ keyId: "p", model: "small", chatModel: null });
    expect(await service.resolveFor(person(), "design_review")).toMatchObject({ keyId: "app", model: "app-model" });
  });

  it("passes over a key copied from another owner, or sealed with an old secret", async () => {
    const copied = storedKey({ id: "own", userId: "u1", keyCiphertext: sealedFor("u2") });
    const old = storedKey({ id: "old", userId: "u3", keyCiphertext: seal(KEY, "another secret", contextOf("u3")) });
    const { service } = build([app, copied, old]);
    expect(await service.resolveFor(person("u1"))).toMatchObject({ keyId: "app" });
    expect(await service.resolveFor(person("u3"))).toMatchObject({ keyId: "app" });
  });

  it("tells keys that no longer open from having none", async () => {
    const old = storedKey({ id: "old", keyCiphertext: seal(KEY, "another secret", contextOf(null)) });
    expect(await build([old]).service.statusFor(person())).toMatchObject({ available: false, unreadable: true });
    expect(await build([]).service.statusFor(person())).toMatchObject({ available: false, unreadable: false });
    expect(await build([old, app]).service.statusFor(person())).toMatchObject({ unreadable: true });
    expect(await build([app]).service.statusFor(person())).toMatchObject({ available: true, unreadable: false });
  });

  it("is off without the secret", async () => {
    const { service } = build([app], { configured: false });
    expect(await service.resolveFor(person())).toBeNull();
    expect(await service.statusFor(person())).toMatchObject({ available: false, storageReady: false });
  });
});

describe("backupsFor", () => {
  it("offers starred models of the same owner only, on the same key first", async () => {
    const rows = [
      storedKey({ id: "a", favoriteModels: ["a1"], isActive: false, keyCiphertext: sealedFor(null) }),
      storedKey({ id: "b", model: "main", favoriteModels: ["main", "b1"], keyCiphertext: sealedFor(null) }),
      storedKey({ id: "own", userId: "u1", favoriteModels: ["private"], keyCiphertext: sealedFor("u1") }),
    ];
    const { service } = build(rows);
    const chosen = (await service.resolveFor(person("u9")))!;
    expect((await service.backupsFor(person("u9"), chosen)).map((b) => b.model)).toEqual(["b1", "a1"]);
    const mine = (await service.resolveFor(person("u1")))!;
    expect(await service.backupsFor(person("u1"), mine)).toMatchObject([{ model: "private", source: "user" }]);
  });
});

describe("an Ollama address", () => {
  const ollama = { ...newKey, provider: "ollama" as const };

  it("is refused on a private network in production", async () => {
    for (const baseUrl of ["http://localhost:11434", "https://169.254.169.254/", "https://10.0.0.5", "https://[::1]"])
      await expect(build().service.add(person(), "own", { ...ollama, baseUrl })).rejects.toMatchObject({ errors: [{ field: "baseUrl" }] });
    expect(listModels).not.toHaveBeenCalled();
  });

  it("is allowed on a private network in development", async () => {
    const saved = await build([], { allowPrivate: true }).service.add(person(), "own", { ...ollama, apiKey: "", baseUrl: "http://localhost:11434" });
    expect(saved).toMatchObject({ baseUrl: "http://localhost:11434", keyLast4: "" });
  });

  it("never sends the saved key to a new address", async () => {
    const row = storedKey({ id: "k", userId: "u1", provider: "ollama", baseUrl: "https://a.example", keyCiphertext: sealedFor("u1", KEY, "ollama") });
    const { service } = build([row]);
    const moved = { model: "m", name: null, chatModel: null, apiKey: undefined, baseUrl: "https://evil.example" };
    await expect(service.savedModels(person("u1"), "own", "k", moved)).rejects.toMatchObject({ errors: [{ field: "apiKey" }] });
    await expect(service.update(person("u1"), "own", "k", moved)).rejects.toMatchObject({ errors: [{ field: "apiKey" }] });
    expect(listModels).not.toHaveBeenCalled();
    await service.update(person("u1"), "own", "k", { ...moved, apiKey: "a-new-key-123" });
    expect(listModels).toHaveBeenCalledWith("a-new-key-123", "https://evil.example");
  });
});
