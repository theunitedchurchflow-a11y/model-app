import { z } from "zod";
import { idParams, uuid } from "../../../shared/utils/zod";
import { MEMBER_ROLES } from "../domain/roles";

const role = z.enum(MEMBER_ROLES);
const memberParams = z.object({ id: uuid, userId: uuid });

export const addMemberSchema = z.object({
  params: idParams(),
  body: z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254), role }),
});
export const changeMemberSchema = z.object({ params: memberParams, body: z.object({ role }) });
export const memberIdSchema = z.object({ params: memberParams });

export type AddMemberInput = z.infer<typeof addMemberSchema>["body"];
