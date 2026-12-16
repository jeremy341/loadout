export const REAL_REVIEW_ID_BASE = 100_000;

// One switch, one definition: see sample/availability.ts.
export { reviewerSamplesOn } from "./sample/availability";

export const isRealReviewId = (id: number): boolean => Number.isSafeInteger(id) && id >= REAL_REVIEW_ID_BASE;
