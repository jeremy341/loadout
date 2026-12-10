import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

type Person = { email: string; verificationStatus: string | null };
let person: Person | null = null;
const findUnique = mock(async () => person);
const fakeDb = { person: { findUnique } };
const savedAdmissionRequired = process.env.LOADOUT_ADMISSION_REQUIRED;
const savedPilotEmails = process.env.LOADOUT_PILOT_COHORT_EMAILS;

const realDb = await import("./db");
// The double answers for this file only; once it is done the real database accessor takes over, because later test files may
// have this module already linked.
let active = true;
mock.module("./db", () => ({ ...realDb, db: ((...args: Parameters<typeof realDb.db>) => (active ? (fakeDb as never) : realDb.db(...args))) as typeof realDb.db }));
// Local test accounts read the environment, so switch them off there instead of replacing the module for every later test file.
const savedLocalAccounts = process.env.LOADOUT_LOCAL_TEST_ACCOUNTS;
delete process.env.LOADOUT_LOCAL_TEST_ACCOUNTS;
afterAll(() => {
  active = false;
  mock.restore();
  // mock.restore() leaves module mocks in place, which would reach later test files, so put the real modules back.
  if (savedLocalAccounts === undefined) delete process.env.LOADOUT_LOCAL_TEST_ACCOUNTS;
  else process.env.LOADOUT_LOCAL_TEST_ACCOUNTS = savedLocalAccounts;
  if (savedAdmissionRequired === undefined) delete process.env.LOADOUT_ADMISSION_REQUIRED;
  else process.env.LOADOUT_ADMISSION_REQUIRED = savedAdmissionRequired;
  if (savedPilotEmails === undefined) delete process.env.LOADOUT_PILOT_COHORT_EMAILS;
  else process.env.LOADOUT_PILOT_COHORT_EMAILS = savedPilotEmails;
});

const { admissionRefusal, eligibilityFor, eligibilityRefusal } = await import("./eligibility-gate");
const viewer = { id: "person-1", email: "builder@example.test" };

beforeEach(() => {
  delete process.env.LOADOUT_ADMISSION_REQUIRED;
  delete process.env.LOADOUT_PILOT_COHORT_EMAILS;
  person = { email: viewer.email, verificationStatus: "verified" };
});

describe("participant admission", () => {
  test("the admission gate is off when unset", async () => {
    person = { email: viewer.email, verificationStatus: "pending" };
    expect(await eligibilityFor(viewer)).toBe("unverified");
  });

  test("the new admission refusal is off by default while existing verification refusal remains", async () => {
    person = { email: viewer.email, verificationStatus: "pending" };
    expect(await admissionRefusal(viewer)).toBeNull();
    expect((await eligibilityRefusal(viewer))?.toLowerCase()).toContain("hack club auth has not verified");
  });

  test("the admission gate denies an unverified person with a clear state", async () => {
    process.env.LOADOUT_ADMISSION_REQUIRED = "true";
    person = { email: viewer.email, verificationStatus: "pending" };
    expect(await eligibilityFor(viewer)).toBe("not_admitted");
    expect((await eligibilityRefusal(viewer))?.toLowerCase()).toContain("not admitted yet");
    expect((await admissionRefusal(viewer))?.toLowerCase()).toContain("not admitted yet");
  });

  test("the admission gate allows a verified person when no cohort list is configured", async () => {
    process.env.LOADOUT_ADMISSION_REQUIRED = "true";
    expect(await eligibilityFor(viewer)).toBe("ok");
  });

  test("the configured cohort list matches email case and surrounding whitespace", async () => {
    process.env.LOADOUT_ADMISSION_REQUIRED = "true";
    process.env.LOADOUT_PILOT_COHORT_EMAILS = "OTHER@example.test, BUILDER@example.test ";
    person = { email: " Builder@Example.Test ", verificationStatus: "verified" };
    expect(await eligibilityFor(viewer)).toBe("ok");
  });

  test("the admission gate denies a verified person outside the configured cohort", async () => {
    process.env.LOADOUT_ADMISSION_REQUIRED = "true";
    process.env.LOADOUT_PILOT_COHORT_EMAILS = "other@example.test";
    expect(await eligibilityFor(viewer)).toBe("not_admitted");
  });

  test("a configured list with no usable addresses admits nobody", async () => {
    process.env.LOADOUT_ADMISSION_REQUIRED = "true";
    process.env.LOADOUT_PILOT_COHORT_EMAILS = ", ,";
    expect(await eligibilityFor(viewer)).toBe("not_admitted");
  });

  test("the gate turns on only for the explicit true value", async () => {
    process.env.LOADOUT_ADMISSION_REQUIRED = "1";
    expect(await eligibilityFor(viewer)).toBe("ok");
  });
});
