import { expect, test } from "bun:test";

const samples = await import("./reviewerSamples").catch(() => null);

test("reviewer sample fixtures require a non-production environment or explicit production opt-in", () => {
  expect(samples).not.toBeNull();
  if (!samples) return;
  expect(samples.reviewerSamplesOn({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).toBe(true);
  expect(samples.reviewerSamplesOn({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe(false);
  expect(samples.reviewerSamplesOn({ NODE_ENV: "production", LOADOUT_REVIEWER_SAMPLES: "1" } as NodeJS.ProcessEnv)).toBe(true);
  expect(samples.reviewerSamplesOn({ NODE_ENV: "production", LOADOUT_REVIEWER_SAMPLES: "true" } as NodeJS.ProcessEnv)).toBe(false);
});
