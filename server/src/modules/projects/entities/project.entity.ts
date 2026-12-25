import { Column, Entity, Index } from "typeorm";
import { BaseEntity } from "../../../shared/entities/baseEntity";
import type { ProjectDoc } from "../dto/project.dto";

@Entity("projects")
@Index("IDX_projects_user_updated", ["userId", "updatedAt"])
export class Project extends BaseEntity {
  @Column({ name: "user_id", type: "uuid" })
  userId: string;

  @Column({ type: "varchar", length: 120 })
  name: string;

  @Column({ type: "varchar", length: 500, default: "" })
  description: string;

  @Column({ type: "jsonb" })
  doc: ProjectDoc;

  @Column({ name: "entity_count", type: "integer", default: 0 })
  entityCount: number;

  @Column({ name: "relationship_count", type: "integer", default: 0 })
  relationshipCount: number;

  /** Raised on every save, so a stale tab cannot overwrite newer work. */
  @Column({ type: "integer", default: 1 })
  revision: number;
}
