import { Column, Entity, Index } from "typeorm";
import type { AiProviderId } from "../../../infrastructure/ai/aiProvider";
import { BaseEntity } from "../../../shared/entities/baseEntity";

/** A saved provider key. An owner may have several for one provider, and at most one is in use. */
@Entity("ai_credentials")
export class AiCredential extends BaseEntity {
  /** Null for the app's shared keys. */
  @Index("IDX_ai_credentials_user")
  @Column({ name: "user_id", type: "uuid", nullable: true })
  userId: string | null;

  @Column({ type: "varchar", length: 20 })
  provider: AiProviderId;

  @Column({ type: "varchar", length: 60, nullable: true })
  name: string | null;

  @Column({ type: "varchar", length: 200 })
  model: string;

  /** A cheaper model for the tutor's streamed answers. */
  @Column({ name: "chat_model", type: "varchar", length: 200, nullable: true })
  chatModel: string | null;

  /** Features pinned to this key: `{ feature: model }`. */
  @Column({ name: "feature_models", type: "jsonb", default: {} })
  featureModels: Record<string, string>;

  /** Starred models: quick switches, and the opt-in list of backups. */
  @Column({ name: "favorite_models", type: "jsonb", default: [] })
  favoriteModels: string[];

  /** Ollama only. */
  @Column({ name: "base_url", type: "varchar", length: 500, nullable: true })
  baseUrl: string | null;

  /** Sealed by secretBox. Never leaves AiCredentialService. */
  @Column({ name: "key_ciphertext", type: "text" })
  keyCiphertext: string;

  @Column({ name: "key_last4", type: "varchar", length: 4 })
  keyLast4: string;

  @Column({ name: "is_active", type: "boolean", default: false })
  isActive: boolean;

  @Column({ name: "updated_by_id", type: "uuid", nullable: true })
  updatedById: string | null;
}
