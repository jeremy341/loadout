// The only reviewer fixture preview switch. Production stays live-data-only unless an operator explicitly enables a private preview.
export function reviewerSamplesOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV !== "production" || env.LOADOUT_REVIEWER_SAMPLES === "1";
}

// A preview may show sample records in production, but sample mutations are never available there.
export function sampleActionRefusal(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.NODE_ENV === "production" ? "Not available yet. Sample actions are unavailable in production." : null;
}
