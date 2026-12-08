export const REAL_REVIEW_ID_BASE = 100_000;

export function reviewerSamplesOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV !== "production" || env.LOADOUT_REVIEWER_SAMPLES === "1";
}

export const isRealReviewId = (id: number): boolean => Number.isSafeInteger(id) && id >= REAL_REVIEW_ID_BASE;
