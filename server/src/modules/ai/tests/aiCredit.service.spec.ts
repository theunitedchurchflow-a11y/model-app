import { describe, expect, it, vi } from "vitest";
import type { AiCreditRepository } from "../repositories/aiCredit.repository";
import { AiCreditService } from "../services/aiCredit.service";
import { person } from "./fakes";

function build(over: Partial<Record<keyof AiCreditRepository, unknown>> = {}) {
  const repo = {
    isMetered: vi.fn(async () => true),
    balanceOf: vi.fn(async () => 1000),
    spend: vi.fn(async (_u: string, tokens: number) => Math.min(tokens, 1000)),
    adjust: vi.fn(async (_u: string, amount: number) => (1000 + amount < 0 ? null : 1000 + amount)),
    userExists: vi.fn(async () => true),
    setMetered: vi.fn(async () => {}),
    ...over,
  };
  return { repo, service: new AiCreditService(repo as unknown as AiCreditRepository) };
}
const USER = "2f1c6d3e-0000-4000-8000-000000000001";

describe("AiCreditService", () => {
  it("charges nothing while metering is off", async () => {
    const { service, repo } = build({ isMetered: async () => false });
    expect(await service.charge(person(), "tutor")).toBeNull();
    expect(await service.statusFor(person())).toBeNull();
    expect(repo.balanceOf).not.toHaveBeenCalled();
  });

  it("refuses an empty balance", async () => {
    await expect(build({ balanceOf: async () => 0 }).service.charge(person(), "tutor")).rejects.toMatchObject({ reason: "no_credits", statusCode: 402 });
  });

  it("settles once, however often it is asked", async () => {
    const { service, repo } = build();
    const charge = (await service.charge(person(), "tutor"))!;
    expect(await Promise.all([charge.settle(300), charge.settle(300)])).toEqual([300, 300]);
    expect(repo.spend).toHaveBeenCalledExactlyOnceWith("u1", 300, "tutor");
  });

  it("does not fail the request when the charge cannot be written", async () => {
    const { service } = build({
      spend: async () => {
        throw new Error("database down");
      },
    });
    expect(await (await service.charge(person(), "tutor"))!.settle(10)).toBe(0);
  });

  it("lets only an admin grant tokens, switch metering, or see balances", async () => {
    const { service, repo } = build();
    const user = person("u1");
    expect(() => service.accounts(user, { page: 1, limit: 10 })).toThrow(expect.objectContaining({ statusCode: 403 }));
    await expect(service.summary(user)).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.grant(user, { userId: USER, amount: 5 })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.setMetering(user, false)).rejects.toMatchObject({ statusCode: 403 });
    expect(repo.adjust).not.toHaveBeenCalled();
    expect(repo.setMetered).not.toHaveBeenCalled();
  });

  it("gives and takes back tokens, but never below zero", async () => {
    const { service } = build();
    const admin = person("boss", true);
    expect(await service.grant(admin, { userId: USER, amount: 500 })).toEqual({ userId: USER, balance: 1500 });
    expect(await service.grant(admin, { userId: USER, amount: -1000 })).toEqual({ userId: USER, balance: 0 });
    await expect(service.grant(admin, { userId: USER, amount: -1001 })).rejects.toMatchObject({ statusCode: 422, errors: [{ field: "amount" }] });
  });

  it("does not grant to an account that is gone", async () => {
    await expect(build({ userExists: async () => false }).service.grant(person("b", true), { userId: USER, amount: 5 })).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
