import { z } from "zod";
import { paginationQuery } from "../../../shared/pagination/paginate";
import { idParams, trimmed } from "../../../shared/utils/zod";
import { projectDocSchema } from "./projectDoc.schema";

const name = trimmed(1, 120);
const description = z.string().trim().max(500);

export const listProjectsSchema = z.object({
  query: z.object({ ...paginationQuery, search: z.string().trim().max(100).optional() }),
});

export const createProjectSchema = z.object({
  body: z.object({ name, description: description.default(""), doc: projectDocSchema }),
});

export const saveProjectSchema = z.object({
  params: idParams(),
  body: z.object({ name, description, doc: projectDocSchema, revision: z.number().int().positive() }),
});

export const projectIdSchema = z.object({ params: idParams() });

export type ListProjectsQuery = z.infer<typeof listProjectsSchema>["query"];
export type CreateProjectInput = z.infer<typeof createProjectSchema>["body"];
export type SaveProjectInput = z.infer<typeof saveProjectSchema>["body"];
