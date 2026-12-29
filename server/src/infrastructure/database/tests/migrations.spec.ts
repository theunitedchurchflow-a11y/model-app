import "reflect-metadata";
import type { QueryRunner } from "typeorm";
import { describe, expect, it } from "vitest";
import { migrations } from "../migrations";

/** Runs a migration against a recorder, never a database. */
async function record(step: "up" | "down", schema = "relatedb"): Promise<string[]> {
  const queries: string[] = [];
  const runner = {
    connection: { options: { schema } },
    query: async (sql: string) => void queries.push(sql.replace(/\s+/g, " ").trim()),
  } as unknown as QueryRunner;
  const list = migrations.map((M) => new M());
  for (const m of step === "up" ? list : list.reverse()) await m[step](runner);
  return queries;
}

describe("migrations", () => {
  it("touch only this app's schema: the database is shared", async () => {
    for (const sql of [...(await record("up")), ...(await record("down"))])
      for (const target of sql.match(/(?:TABLE|REFERENCES| ON) "?[a-z_]+"?(?:\."[a-z_]+")?/g)?.filter((t) => t.includes('"')) ?? [])
        expect(target).toContain('"relatedb".');
    await expect(record("up", "public")).rejects.toThrow("own schema");
  });

  it("undo everything they create", async () => {
    const names = (sql: string[], verb: string) => sql.flatMap((q) => new RegExp(`^${verb} TABLE "relatedb"\\."(\\w+)"`).exec(q)?.[1] ?? []).sort();
    const [up, down] = [await record("up"), await record("down")];
    expect(names(up, "CREATE")).toHaveLength(11);
    expect(names(down, "DROP")).toEqual(names(up, "CREATE"));
    expect(up.some((q) => q.includes('ADD COLUMN "is_admin"'))).toBe(true);
    expect(down.some((q) => q.includes('DROP COLUMN "is_admin"'))).toBe(true);
  });
});
