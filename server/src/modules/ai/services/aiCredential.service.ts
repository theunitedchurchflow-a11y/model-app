import { can, assertCan, type Permission } from "../../../config/permissions";
import { env } from "../../../config/env";
import { AI_PROVIDER_LABELS, AiProviderError, messageOf, type AiModelInfo, type AiProviderId } from "../../../infrastructure/ai/aiProvider";
import { modelTier } from "../../../infrastructure/ai/modelTiers";
import { providerFor, type AiProviderResolver } from "../../../infrastructure/ai/providers";
import { checkServerAddress, OLLAMA_CLOUD } from "../../../infrastructure/ai/serverAddress";
import { logger } from "../../../infrastructure/logger/logger";
import { AppError } from "../../../shared/errors/AppError";
import type { Actor } from "../../../shared/http/request";
import { open, seal } from "../../../shared/utils/secretBox";
import type { AiKeySource } from "../domain/aiErrors";
import type { AiFeature } from "../domain/features";
import { toCredentialDTO, type AiCredentialDTO, type AiCredentialListDTO, type AiKeyStatus, type KeyUsageDTO } from "../dto/ai.dto";
import type { AiCredential } from "../entities/aiCredential.entity";
import { AiCredentialRepository, type AiCredentialValues, type AiKeyOwner } from "../repositories/aiCredential.repository";
import { AiUsageRepository } from "../repositories/aiUsage.repository";
import type { AddKeyInput, KeyModelsInput, SavedKeyModelsInput, UpdateKeyInput } from "../validators/aiKeys.schema";

/** `app`: the shared keys, for admins. `own`: the caller's personal keys, which win over the shared ones. */
export type AiKeyScope = "app" | "own";
const SCOPE_PERMISSION: Record<AiKeyScope, Permission> = { app: "ai.managekeys", own: "ai.ownkey" };

/** A shorter key from a hosted provider is a typing mistake. */
const MIN_HOSTED_KEY = 10;
const USAGE_WINDOW_MS = 2 * 86_400_000;

export interface ResolvedCredential {
  keyId: string;
  apiKey: string;
  provider: AiProviderId;
  model: string;
  /** Null when a feature's own model was chosen, because that is the whole choice. */
  chatModel: string | null;
  baseUrl: string | null;
  source: AiKeySource;
}

const fieldError = (field: string, message: string) => AppError.unprocessable(message, [{ field, message }]);
const contextOf = (owner: AiKeyOwner, provider: AiProviderId) => `relatedb:${owner ?? "app"}:${provider}`;

/** A key is opened only in here, only to call its provider, and is never logged, returned or put in a message. */
export class AiCredentialService {
  static Instance = new AiCredentialService();
  constructor(
    private readonly keys: Omit<AiCredentialRepository, never> = AiCredentialRepository.Instance,
    private readonly usage: Pick<AiUsageRepository, "byKeyAndModel"> = AiUsageRepository.Instance,
    private readonly providers: AiProviderResolver = providerFor,
    private readonly secret: { configured: boolean; keysSecret: string } = env.ai,
    private readonly allowPrivateServers = !env.isProduction,
  ) {}

  async list(actor: Actor, scope: AiKeyScope): Promise<AiCredentialListDTO> {
    const keys = await this.keys.listFor(this.ownerFor(actor, scope));
    return { storageReady: this.secret.configured, keys: keys.map(toCredentialDTO) };
  }

  /** The models a typed key can use, before it is saved. */
  models(actor: Actor, scope: AiKeyScope, { provider, apiKey, baseUrl }: KeyModelsInput): Promise<AiModelInfo[]> {
    this.ownerFor(actor, scope);
    return this.verify(provider, apiKey, this.serverFor(provider, baseUrl, null));
  }

  /** The models a saved key can use, or a replacement typed over it. */
  async savedModels(actor: Actor, scope: AiKeyScope, id: string, input: SavedKeyModelsInput): Promise<AiModelInfo[]> {
    const owner = this.ownerFor(actor, scope);
    const key = await this.existing(owner, id);
    const baseUrl = this.serverFor(key.provider, input.baseUrl, key.baseUrl);
    return this.verify(key.provider, input.apiKey ?? this.reopen(owner, key, baseUrl), baseUrl);
  }

  /** Every key is tried with its provider before it is stored. */
  async add(actor: Actor, scope: AiKeyScope, { provider, apiKey, baseUrl, makeActive, ...choice }: AddKeyInput): Promise<AiCredentialDTO> {
    const owner = this.ownerFor(actor, scope);
    this.assertStorage();
    const server = this.serverFor(provider, baseUrl, null);
    await this.verify(provider, apiKey, server);
    const values = { ...choice, provider, baseUrl: server, updatedById: actor.id, ...this.sealed(owner, provider, apiKey) };
    const saved = await this.keys.add(owner, values, makeActive);
    this.audit(actor, scope, "saved", saved);
    return toCredentialDTO(saved);
  }

  /** Without a new key, only the choices change, and the provider is asked again only if the server's address did. */
  async update(actor: Actor, scope: AiKeyScope, id: string, { apiKey, baseUrl, ...choice }: UpdateKeyInput): Promise<AiCredentialDTO> {
    const owner = this.ownerFor(actor, scope);
    this.assertStorage();
    const key = await this.existing(owner, id);
    const server = this.serverFor(key.provider, baseUrl, key.baseUrl);
    if (apiKey !== undefined || server !== key.baseUrl) await this.verify(key.provider, apiKey ?? this.reopen(owner, key, server), server);
    return this.change(actor, scope, id, { ...choice, baseUrl: server, ...(apiKey !== undefined ? this.sealed(owner, key.provider, apiKey) : {}) });
  }

  /** One click: changes the model and nothing else, without asking the provider. */
  setModel(actor: Actor, scope: AiKeyScope, id: string, model: string): Promise<AiCredentialDTO> {
    return this.change(actor, scope, id, { model });
  }

  setFavoriteModels(actor: Actor, scope: AiKeyScope, id: string, models: string[]): Promise<AiCredentialDTO> {
    return this.change(actor, scope, id, { favoriteModels: [...new Set(models)] });
  }

  async activate(actor: Actor, scope: AiKeyScope, id: string): Promise<void> {
    const owner = this.ownerFor(actor, scope);
    const key = await this.existing(owner, id);
    await this.keys.activate(owner, id);
    this.audit(actor, scope, "activated", key);
  }

  async remove(actor: Actor, scope: AiKeyScope, id: string): Promise<void> {
    const owner = this.ownerFor(actor, scope);
    const key = await this.existing(owner, id);
    await this.keys.retire(owner, id);
    this.audit(actor, scope, "removed", key);
  }

  /** Null puts the feature back on the key in use. */
  async setFeatureModel(actor: Actor, scope: AiKeyScope, feature: AiFeature, target: { keyId: string; model: string } | null): Promise<void> {
    const owner = this.ownerFor(actor, scope);
    const keys = await this.keys.listFor(owner);
    if (target && !keys.some((k) => k.id === target.keyId)) throw fieldError("keyId", "Save that key first.");
    await this.keys.pinFeature(owner, feature, target);
    const before = keys.find((k) => k.featureModels[feature]);
    logger.info(
      {
        audit: "ai_key.feature_model",
        actorId: actor.id,
        scope,
        feature,
        before: before ? { keyId: before.id, model: before.featureModels[feature] } : null,
        after: target,
      },
      "ai key changed",
    );
  }

  /** What ran on the owner's keys since the viewer's midnight. */
  async keyUsage(actor: Actor, scope: AiKeyScope, since: Date): Promise<KeyUsageDTO[]> {
    const ids = (await this.keys.listFor(this.ownerFor(actor, scope))).map((k) => k.id);
    const earliest = new Date(Date.now() - USAGE_WINDOW_MS);
    return ids.length > 0 ? this.usage.byKeyAndModel(ids, since > earliest ? since : earliest) : [];
  }

  /**
   * The key a request runs on. For the person's own keys and then the app's: the one with this feature pinned, else the one in use.
   * A key that will not open, because the server's secret changed, is passed over.
   */
  async resolveFor(actor: Actor, feature?: AiFeature): Promise<ResolvedCredential | null> {
    if (!this.secret.configured) return null;
    const owners: AiKeyOwner[] = can(actor, "ai.ownkey") ? [actor.id, null] : [null];
    for (const owner of owners) {
      const keys = await this.keys.listFor(owner);
      const pinned = feature && keys.find((k) => k.featureModels[feature]);
      for (const key of [pinned, keys.find((k) => k.isActive)]) {
        const apiKey = key && this.unseal(owner, key);
        if (!key || apiKey === null || apiKey === undefined) continue;
        const pin = feature && key === pinned ? key.featureModels[feature] : undefined;
        return this.resolved(owner, key, apiKey, pin ?? key.model, pin ? null : key.chatModel);
      }
    }
    return null;
  }

  /**
   * What to try when the chosen model has run out: the models its owner starred, on the same key first.
   * Starring is how the owner agrees to this, and a request never moves to another owner's bill.
   */
  async backupsFor(actor: Actor, chosen: ResolvedCredential): Promise<ResolvedCredential[]> {
    const owner = chosen.source === "user" ? actor.id : null;
    const keys = await this.keys.listFor(owner);
    return [...keys]
      .sort((a, b) => Number(b.id === chosen.keyId) - Number(a.id === chosen.keyId))
      .flatMap((key) => {
        const models = key.favoriteModels.filter((m) => key.id !== chosen.keyId || m !== chosen.model);
        const apiKey = models.length > 0 ? this.unseal(owner, key) : null;
        return apiKey === null ? [] : models.map((model) => this.resolved(owner, key, apiKey, model, null));
      });
  }

  async statusFor(actor: Actor, feature?: AiFeature): Promise<AiKeyStatus> {
    const found = await this.resolveFor(actor, feature);
    // One of the saved keys is always in use, so finding none while some are saved means that they did not open.
    const unreadable = !found && this.secret.configured && (await Promise.all([this.keys.listFor(actor.id), this.keys.listFor(null)])).flat().length > 0;
    return {
      available: found !== null,
      source: found?.source ?? null,
      provider: found?.provider ?? null,
      providerLabel: found && AI_PROVIDER_LABELS[found.provider],
      model: found?.model ?? null,
      storageReady: this.secret.configured,
      unreadable,
    };
  }

  private resolved(owner: AiKeyOwner, key: AiCredential, apiKey: string, model: string, chatModel: string | null): ResolvedCredential {
    return { keyId: key.id, apiKey, provider: key.provider, model, chatModel, baseUrl: key.baseUrl, source: owner ? "user" : "app" };
  }

  private ownerFor(actor: Actor, scope: AiKeyScope): AiKeyOwner {
    assertCan(actor, SCOPE_PERMISSION[scope]);
    return scope === "own" ? actor.id : null;
  }

  private async existing(owner: AiKeyOwner, id: string): Promise<AiCredential> {
    const key = await this.keys.findFor(owner, id);
    if (!key) throw AppError.notFound("That AI key is no longer saved");
    return key;
  }

  private async change(actor: Actor, scope: AiKeyScope, id: string, values: AiCredentialValues): Promise<AiCredentialDTO> {
    const owner = this.ownerFor(actor, scope);
    const before = await this.existing(owner, id);
    const saved = await this.keys.change(owner, id, { ...values, updatedById: actor.id });
    if (!saved) throw AppError.notFound("That AI key is no longer saved");
    this.audit(actor, scope, "changed", saved, { previousModel: before.model, keyReplaced: values.keyCiphertext !== undefined });
    return toCredentialDTO(saved);
  }

  private assertStorage(): void {
    if (!this.secret.configured)
      throw AppError.unavailable("AI keys cannot be saved yet: the server has no AI_KEYS_SECRET. Ask whoever runs this server to add it.");
  }

  private sealed(owner: AiKeyOwner, provider: AiProviderId, apiKey: string): AiCredentialValues {
    // A very short key, which only a self-hosted server would have, is not shown at all.
    const keyLast4 = apiKey.length >= MIN_HOSTED_KEY ? apiKey.slice(-4) : "";
    return { keyCiphertext: seal(apiKey, this.secret.keysSecret, contextOf(owner, provider)), keyLast4 };
  }

  private unseal(owner: AiKeyOwner, key: AiCredential): string | null {
    const apiKey = open(key.keyCiphertext, this.secret.keysSecret, contextOf(owner, key.provider));
    if (apiKey === null) logger.warn({ keyId: key.id }, "ai key could not be opened; was AI_KEYS_SECRET changed?");
    return apiKey;
  }

  /** The stored key, for its own server only: sending it to a newly typed address would hand it to whoever runs that one. */
  private reopen(owner: AiKeyOwner, key: AiCredential, baseUrl: string | null): string {
    const apiKey = this.unseal(owner, key);
    if (apiKey === null) throw fieldError("apiKey", "Enter the API key again.");
    if (apiKey !== "" && baseUrl !== key.baseUrl) throw fieldError("apiKey", "Enter the API key to use it with the new address.");
    return apiKey;
  }

  private serverFor(provider: AiProviderId, typed: string | null | undefined, saved: string | null): string | null {
    if (provider !== "ollama") return null;
    const server = checkServerAddress(typed || saved || OLLAMA_CLOUD, this.allowPrivateServers);
    if ("problem" in server) throw fieldError("baseUrl", server.problem);
    return server.url;
  }

  private async verify(provider: AiProviderId, apiKey: string, baseUrl: string | null): Promise<AiModelInfo[]> {
    const label = AI_PROVIDER_LABELS[provider];
    if (provider !== "ollama" && apiKey.length < MIN_HOSTED_KEY) throw fieldError("apiKey", "That does not look like a complete API key. Paste the whole key.");
    try {
      const models = await this.providers(provider).listModels(apiKey, baseUrl ?? undefined);
      return models.map((m) => ({ ...m, tier: modelTier(provider, m.id) }));
    } catch (err) {
      const kind = err instanceof AiProviderError ? err.kind : "unknown";
      logger.warn({ provider, kind, detail: this.withoutKey(messageOf(err), apiKey) }, "ai key check failed");
      if (kind === "auth") throw fieldError("apiKey", `${label} did not accept this API key.`);
      throw AppError.badGateway(`${label} could not be reached to check this key. Try again in a moment.`);
    }
  }

  /** Some vendors repeat the key in their error. */
  private withoutKey(text: string, apiKey: string): string {
    return (apiKey ? text.replaceAll(apiKey, "[key]") : text).slice(0, 600);
  }

  private audit(actor: Actor, scope: AiKeyScope, action: string, key: AiCredential, extra: object = {}): void {
    logger.info({ audit: `ai_key.${action}`, actorId: actor.id, scope, keyId: key.id, provider: key.provider, model: key.model, ...extra }, "ai key changed");
  }
}
