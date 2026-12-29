import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from "typeorm";
import type { MemberRole } from "../domain/roles";

/** Someone without an account whom a project was shared with. They become a member by opening the link in their email. */
@Entity("project_invitations")
@Unique("UQ_project_invitations_project_email", ["projectId", "email"])
export class ProjectInvitation {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "project_id", type: "uuid" })
  projectId: string;

  /** Lower-cased, like the emails of accounts. */
  @Column({ type: "varchar", length: 254 })
  email: string;

  @Column({ type: "varchar", length: 10 })
  role: MemberRole;

  /** SHA-256 of the token. The token itself exists only in the link. */
  @Column({ name: "token_hash", type: "char", length: 64, unique: true })
  tokenHash: string;

  @Column({ name: "invited_by_id", type: "uuid", nullable: true })
  invitedById: string | null;

  @Column({ name: "expires_at", type: "timestamptz" })
  expiresAt: Date;

  /** Kept after it was used, so that the link in the email still leads to the project. */
  @Column({ name: "accepted_at", type: "timestamptz", nullable: true })
  acceptedAt: Date | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
