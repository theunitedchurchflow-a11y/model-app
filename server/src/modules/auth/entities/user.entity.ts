import { Column, Entity, Index } from "typeorm";
import { BaseEntity } from "../../../shared/entities/baseEntity";

@Entity("users")
export class User extends BaseEntity {
  /** Stored lower-cased, so the unique index is also the lookup index. */
  @Index("UQ_users_email", { unique: true })
  @Column({ type: "varchar", length: 254 })
  email: string;

  @Column({ type: "varchar", length: 80 })
  name: string;

  /** scrypt hash with its own salt and cost. Never selected by default, never sent to a client. */
  @Column({ name: "password_hash", type: "varchar", length: 255, select: false })
  passwordHash?: string;
}
