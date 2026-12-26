import { IsNull } from "typeorm";
import { BaseRepository, runInTransaction, type Tx } from "../../../shared/repositories/baseRepository";
import { AiCredential } from "../entities/aiCredential.entity";

/** A person's id, or null for the app's shared keys. */
export type AiKeyOwner = string | null;

export type AiCredentialValues = Partial<
  Pick<AiCredential, "provider" | "name" | "model" | "chatModel" | "baseUrl" | "keyCiphertext" | "keyLast4" | "favoriteModels" | "updatedById">
>;

const ownedBy = (owner: AiKeyOwner) => ({ userId: owner ?? IsNull() });

export class AiCredentialRepository extends BaseRepository<AiCredential> {
  static Instance = new AiCredentialRepository();
  private constructor() {
    super(AiCredential);
  }

  /** Oldest first, so that the list keeps its order when a key is edited. */
  listFor(owner: AiKeyOwner, tx?: Tx): Promise<AiCredential[]> {
    return this.repo(tx).find({ where: ownedBy(owner), order: { createdAt: "ASC", id: "ASC" } });
  }

  /** Scoped to the owner: someone else's id finds nothing. */
  findFor(owner: AiKeyOwner, id: string): Promise<AiCredential | null> {
    return this.repo().findOne({ where: { ...ownedBy(owner), id } });
  }

  /** The owner's first key is in use from the start; a later one only when asked. */
  add(owner: AiKeyOwner, values: AiCredentialValues, makeActive: boolean): Promise<AiCredential> {
    return this.forOwner(owner, async (tx) => {
      const isActive = makeActive || !(await this.listFor(owner, tx)).some((k) => k.isActive);
      if (isActive) await this.deactivateAll(owner, tx);
      return this.repo(tx).save(this.repo(tx).create({ ...values, userId: owner, featureModels: {}, favoriteModels: [], isActive }));
    });
  }

  /** Null when the key was removed in the meantime. */
  async change(owner: AiKeyOwner, id: string, values: AiCredentialValues): Promise<AiCredential | null> {
    await this.repo().update({ ...ownedBy(owner), id }, values);
    return this.findFor(owner, id);
  }

  activate(owner: AiKeyOwner, id: string): Promise<void> {
    return this.forOwner(owner, async (tx) => {
      if (!(await this.listFor(owner, tx)).some((k) => k.id === id)) return;
      await this.deactivateAll(owner, tx);
      await this.repo(tx).update({ id }, { isActive: true });
    });
  }

  /** Blanks the sealed key, so that it is gone and not only hidden. Another saved key takes over from the one in use. */
  retire(owner: AiKeyOwner, id: string): Promise<void> {
    return this.forOwner(owner, async (tx) => {
      const keys = await this.listFor(owner, tx);
      const key = keys.find((k) => k.id === id);
      if (!key) return;
      await this.repo(tx).update({ id }, { keyCiphertext: "", isActive: false, featureModels: {}, deletedAt: new Date() });
      const next = keys.find((k) => k.id !== id);
      if (key.isActive && next) await this.repo(tx).update({ id: next.id }, { isActive: true });
    });
  }

  /** Pins a feature to one of the owner's keys and takes it off all the others. A null target only takes it off. */
  pinFeature(owner: AiKeyOwner, feature: string, target: { keyId: string; model: string } | null): Promise<void> {
    return this.forOwner(owner, async (tx) => {
      for (const key of await this.listFor(owner, tx)) {
        const { [feature]: current, ...others } = key.featureModels;
        const wanted = key.id === target?.keyId ? target.model : undefined;
        if (current !== wanted) await this.repo(tx).update({ id: key.id }, { featureModels: wanted ? { ...others, [feature]: wanted } : others });
      }
    });
  }

  private async deactivateAll(owner: AiKeyOwner, tx: Tx): Promise<void> {
    await this.repo(tx).update({ ...ownedBy(owner), isActive: true }, { isActive: false });
  }

  /** One change at a time per owner, so that two tabs cannot leave two keys in use. */
  private forOwner<T>(owner: AiKeyOwner, work: (tx: Tx) => Promise<T>): Promise<T> {
    return runInTransaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`relatedb:ai-keys:${owner ?? "app"}`]);
      return work(tx);
    });
  }
}
