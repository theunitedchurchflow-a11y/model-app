import { defineConfig } from "vitest/config";

/** These win over `.env`, so that no test can reach the real database or use the real secret. */
export default defineConfig({
  test: {
    include: ["src/**/*.spec.ts"],
    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL: "postgres://nobody:nothing@127.0.0.1:1/none",
      DATABASE_SSL: "false",
      DB_SCHEMA: "relatedb",
      AI_KEYS_SECRET: "a-test-secret-that-is-long-enough-000",
    },
  },
});
