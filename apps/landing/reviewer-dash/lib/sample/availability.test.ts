import { describe, expect, test } from "bun:test";
import { reviewerSamplesOn, sampleActionRefusal } from "./availability";

describe("reviewer sample availability", () => {
  test("production is live-only unless the private preview switch is exactly one", () => {
    expect(reviewerSamplesOn({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe(false);
    expect(reviewerSamplesOn({ NODE_ENV: "production", LOADOUT_REVIEWER_SAMPLES: "true" } as NodeJS.ProcessEnv)).toBe(false);
    expect(reviewerSamplesOn({ NODE_ENV: "production", LOADOUT_REVIEWER_SAMPLES: "1" } as NodeJS.ProcessEnv)).toBe(true);
  });

  test("non-production keeps sample previews available", () => {
    expect(reviewerSamplesOn({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).toBe(true);
    expect(reviewerSamplesOn({ NODE_ENV: "test" } as NodeJS.ProcessEnv)).toBe(true);
  });

  test("production sample actions stay unavailable even when preview data is enabled", () => {
    expect(sampleActionRefusal({ NODE_ENV: "production", LOADOUT_REVIEWER_SAMPLES: "1" } as NodeJS.ProcessEnv)).toBe("Not available yet. Sample actions are unavailable in production.");
    expect(sampleActionRefusal({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).toBeNull();
  });
});
