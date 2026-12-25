import type { z } from "zod";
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
