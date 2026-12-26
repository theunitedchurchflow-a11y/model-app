import { Column, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

/** A person's token balance. It changes only in AiCreditRepository, together with a ledger row. */
@Entity("ai_credit_accounts")
export class AiCreditAccount {
  @PrimaryColumn({ name: "user_id", type: "uuid" })
  userId: string;

  /** The driver returns bigint as text. */
  @Column({ type: "bigint", default: 0 })
  balance: string;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
