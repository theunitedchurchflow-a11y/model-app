import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

export type AiCreditType = "grant" | "adjustment" | "usage";

/** The ledger. Rows are only ever added; clearing history hides them from their owner. */
@Entity("ai_credit_transactions")
@Index("IDX_ai_credit_transactions_user_created", ["userId", "createdAt"])
@Index("IDX_ai_credit_transactions_created", ["createdAt"])
export class AiCreditTransaction {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "uuid" })
  userId: string;

  @Column({ type: "varchar", length: 20 })
  type: AiCreditType;

  /** Negative when tokens were used or taken back. */
  @Column({ type: "bigint" })
  amount: string;

  @Column({ name: "balance_after", type: "bigint" })
  balanceAfter: string;

  @Column({ type: "varchar", length: 50, nullable: true })
  feature: string | null;

  @Column({ type: "varchar", length: 300, nullable: true })
  note: string | null;

  /** The admin who made the change. */
  @Column({ name: "actor_id", type: "uuid", nullable: true })
  actorId: string | null;

  @Column({ name: "hidden_at", type: "timestamptz", nullable: true })
  hiddenAt: Date | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
