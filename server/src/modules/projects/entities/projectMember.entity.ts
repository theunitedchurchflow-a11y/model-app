import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from "typeorm";
import type { MemberRole } from "../domain/roles";

/** Someone other than the owner who can open a project. */
@Entity("project_members")
export class ProjectMember {
  @PrimaryColumn({ name: "project_id", type: "uuid" })
  projectId: string;

  @Index("IDX_project_members_user")
  @PrimaryColumn({ name: "user_id", type: "uuid" })
  userId: string;

  @Column({ type: "varchar", length: 10 })
  role: MemberRole;

  @Column({ name: "added_by_id", type: "uuid", nullable: true })
  addedById: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
