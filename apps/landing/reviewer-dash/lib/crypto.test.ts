import { describe, expect, test } from "bun:test";
import * as platform from "@/lib/platform/pii-crypto";
import * as old from "./crypto";

describe("the old crypto import path", () => {
  test("is the platform module, not a copy", () => {
    expect(old.encryptPII).toBe(platform.encryptPII);
    expect(old.decryptPII).toBe(platform.decryptPII);
    expect(old.decryptPIIWithRotation).toBe(platform.decryptPIIWithRotation);
    expect(old.piiKey).toBe(platform.piiKey);
  });
});
