import { expect, test } from "bun:test";
import { sampleHackatimeReport } from "./hackatimeEvidence";

const projects = [{ name: "Fixture project", minutes: 37 }];

test("fixture Hackatime numbers are absent in production unless explicitly opted in", () => {
  const production = sampleHackatimeReport(projects, { NODE_ENV: "production" } as NodeJS.ProcessEnv);
  expect(production.sample).toBe(false);
  expect(production.totalSeconds).toBeNull();
  expect(production.projectNames).toEqual([]);

  const optedIn = sampleHackatimeReport(projects, { NODE_ENV: "production", LOADOUT_REVIEWER_SAMPLES: "1" } as NodeJS.ProcessEnv);
  expect(optedIn.sample).toBe(true);
  expect(optedIn.totalSeconds).toBe(2_220);
});
