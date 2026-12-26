import { Column, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

/** One row for the whole app. Until it exists, AI on the shared key is metered. */
@Entity("ai_settings")
export class AiSettings {
  @PrimaryColumn({ type: "smallint", default: 1 })
  id: number;

  @Column({ type: "boolean", default: true })
  metered: boolean;

  @Column({ name: "updated_by_id", type: "uuid", nullable: true })
  updatedById: string | null;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
