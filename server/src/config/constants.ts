export const PAGINATION = { defaultLimit: 20, maxLimit: 100 } as const;
export const BODY_LIMIT = "2mb";
export const PROJECT_LIMITS = { entities: 200, attributes: 100, relationships: 500, rowsPerEntity: 500 } as const;
export const AI_LIMITS = { question: 1000, facts: 24_000, history: 8, maxTokens: 16_000 } as const;
export const AUTH = { minPassword: 8, maxPassword: 200, sessionDays: 30 } as const;
export const SHUTDOWN_TIMEOUT_MS = 10_000;
