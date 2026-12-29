export const PAGINATION = { defaultLimit: 20, maxLimit: 100 } as const;
export const BODY_LIMIT = "2mb";
export const PROJECT_LIMITS = { entities: 200, attributes: 100, relationships: 500, rowsPerEntity: 500, members: 50 } as const;
/** How long the link in an invitation works. */
export const INVITATION_DAYS = 14;
export const AI_LIMITS = {
  question: 1000,
  facts: 24_000,
  /** Stories are about the whole app, so the largest projects have to fit: 110 models with 1,000 columns take 40,000. */
  storyFacts: 100_000,
  history: 8,
  answerTokens: 16_000,
  favoriteModels: 8,
  description: 6000,
  images: 3,
  draftTables: 30,
  draftColumns: 40,
  draftTimeoutMs: 180_000,
  maxGrant: 100_000_000,
} as const;
export const AUTH = { minPassword: 8, maxPassword: 200, sessionDays: 30 } as const;
export const SHUTDOWN_TIMEOUT_MS = 10_000;
