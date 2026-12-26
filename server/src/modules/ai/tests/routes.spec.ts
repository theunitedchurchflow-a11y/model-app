import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { globalErrorHandler } from "../../../shared/middleware/errorHandler.middleware";
import { aiRoutes } from "../routes/ai.routes";
import { person } from "./fakes";

/** Every route is really asked, as someone who is not an admin. A refusal comes before any database call, so none is needed. */
const app = express();
let base = "";
let server: ReturnType<typeof app.listen>;
let signedIn = true;

beforeAll(async () => {
  app.use(express.json());
  app.use((req, _res, next) => {
    if (signedIn) req.actor = person("u1");
    next();
  });
  app.use(aiRoutes);
  app.use(globalErrorHandler);
  await new Promise<void>((ready) => (server = app.listen(0, "127.0.0.1", () => ready())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

const routes = aiRoutes.stack.flatMap((layer) => {
  const route = layer.route as unknown as { path: string; methods: Record<string, boolean> } | undefined;
  return route ? Object.keys(route.methods).map((method) => ({ method: method.toUpperCase(), path: route.path })) : [];
});
const ask = async ({ method, path }: { method: string; path: string }) => (await fetch(base + path.replace(/:\w+/g, "x"), { method })).status;

describe("AI routes", () => {
  it("keep everyone but an admin out of the app's keys, balances and report", async () => {
    const admin = routes.filter((r) => r.path.startsWith("/ai/app"));
    expect(admin.length).toBeGreaterThanOrEqual(17);
    for (const route of admin) expect(await ask(route), `${route.method} ${route.path}`).toBe(403);
  });

  it("all need someone signed in", async () => {
    signedIn = false;
    for (const route of routes) expect(await ask(route), `${route.method} ${route.path}`).toBe(401);
    signedIn = true;
  });
});
