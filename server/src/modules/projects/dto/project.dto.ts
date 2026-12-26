import type { z } from "zod";
import type { ProjectRole } from "../domain/roles";
import type { projectDocSchema } from "../validators/projectDoc.schema";

export type ProjectDoc = z.infer<typeof projectDocSchema>;

export interface ProjectListItemDTO {
  id: string;
  name: string;
  description: string;
  entityCount: number;
  relationshipCount: number;
  createdAt: Date;
  updatedAt: Date;
  /** What the person asking may do with it. */
  role: ProjectRole;
  ownerName: string;
}

export interface ProjectRecord extends ProjectListItemDTO {
  doc: ProjectDoc;
  revision: number;
}

export interface ProjectSavedDTO {
  id: string;
  revision: number;
  updatedAt: Date;
}
