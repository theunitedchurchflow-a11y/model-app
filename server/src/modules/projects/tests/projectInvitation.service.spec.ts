import { describe, expect, it } from "vitest";
import type { EmailMessage } from "../../../infrastructure/email/emailProvider";
import { person } from "../../ai/tests/fakes";
import { hashToken } from "../../auth/domain/sessionToken";
import type { MemberRole } from "../domain/roles";
import type { FoundInvitation } from "../dto/projectInvitation.dto";
import { ProjectInvitationService } from "../services/projectInvitation.service";

const PROJECT = { id: "p1", name: "Budgets" };

/** The service over a store in memory. */
function setup({ emailWorks = true } = {}) {
  const rows = new Map<string, FoundInvitation>();
  const access = new Map<string, MemberRole>();
  const sent: EmailMessage[] = [];
  const service = new ProjectInvitationService(
    {
      invite: async ({ projectId, email, role, tokenHash, invitedById }) => {
        rows.clear();
        rows.set(tokenHash, { id: "i1", projectId, email, role, invitedById, acceptedAt: null, projectName: PROJECT.name, inviterName: "owner" });
      },
      findByToken: async (hash) => rows.get(hash) ?? null,
      markAccepted: async (id) => {
        const row = [...rows.values()].find((r) => r.id === id && !r.acceptedAt);
        if (row) row.acceptedAt = new Date();
        return Boolean(row);
      },
    },
    { add: async (_projectId, userId, role) => Boolean(access.set(userId, role)) },
    { accessOf: async (_id, userId) => (access.has(userId) ? { ownerId: "owner", name: PROJECT.name, role: access.get(userId)!, revision: 1 } : null) },
    { findByEmail: async () => null },
    { trySend: async (message) => emailWorks && Boolean(sent.push(message)) },
    (work) => work(undefined as never),
  );
  const invite = async () => {
    const result = await service.invite(person("owner"), { project: PROJECT, email: "guest@example.test", role: "editor" });
    const token = /\/invite\/([\w-]+)/.exec(result.link ?? sent.at(-1)?.text ?? "")?.[1] ?? "";
    return { ...result, token };
  };
  return { service, rows, access, sent, invite };
}

describe("invitations", () => {
  it("email a personal link, and store only its hash", async () => {
    const { rows, sent, invite } = setup();
    const { token, emailed, link } = await invite();
    expect({ emailed, link }).toEqual({ emailed: true, link: null });
    expect(sent[0]?.to).toBe("guest@example.test");
    expect([...rows.keys()]).toEqual([hashToken(token)]);
  });

  it("hand the link to the person who shares when the email does not go out", async () => {
    const { service, invite } = setup({ emailWorks: false });
    const { token, emailed } = await invite();
    expect(emailed).toBe(false);
    expect(await service.preview(token)).toEqual({ email: "guest@example.test", projectName: "Budgets", inviterName: "owner", hasAccount: false });
  });

  it("give the invited person the chosen role, and still lead to the project when opened again", async () => {
    const { service, access, invite } = setup();
    const { token } = await invite();
    expect(await service.accept(person("guest"), token)).toEqual({ projectId: "p1" });
    expect(access.get("guest")).toBe("editor");
    expect(await service.accept(person("guest"), token)).toEqual({ projectId: "p1" });
  });

  it("give nobody else access, and do not bring back access that was taken away", async () => {
    const { service, access, invite } = setup();
    const { token } = await invite();
    await expect(service.accept(person("other"), token)).rejects.toMatchObject({ statusCode: 403 });
    expect(access.size).toBe(0);
    await service.accept(person("guest"), token);
    access.clear();
    await expect(service.accept(person("guest"), token)).rejects.toMatchObject({ statusCode: 404 });
    expect(access.size).toBe(0);
  });

  it("stop working once replaced", async () => {
    const { service, invite } = setup();
    const { token } = await invite();
    await invite();
    await expect(service.preview(token)).rejects.toMatchObject({ statusCode: 404 });
  });
});
