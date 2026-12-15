import { describe, expect, test } from "bun:test";
import * as access from "@/lib/reviewer/access";
import * as roles from "./roles";
import { fromPixlPermission, roleKeysForLog, toPixlPermissions } from "./sample/role-grants";

// The desk's role file and the platform's access file used to define the same roles with different strings ("review" against
// "reviewer", "review_hardware_only" against "reviewer_hardware_only"). The platform's strings are the ones stored in RoleGrant, so
// they are the only ones: roles.ts re-exports them, and there is nothing to translate between.
describe("one role vocabulary", () => {
  test("each role the desk file names is the platform's string", () => {
    expect(roles.REVIEW).toBe(access.REVIEWER);
    expect(roles.REVIEW_HARDWARE_ONLY).toBe(access.HARDWARE_ONLY);
    expect(roles.REVIEW_SOFTWARE_ONLY).toBe(access.SOFTWARE_ONLY);
    expect(roles.SECOND_PASS).toBe(access.SECOND_PASS);
    expect(roles.NO_REVIEW).toBe(access.NO_REVIEW);
    expect(roles.EDIT_SUBMISSION).toBe(access.EDIT_SUBMISSION);
    expect(roles.AI_DRAFT).toBe(access.AI_DRAFT);
    expect(roles.FRAUD_REVIEW).toBe(access.FRAUD_REVIEW);
    expect(roles.FULL_QUEUE).toBe(access.FULL_QUEUE);
  });

  test("the strings are the ones production stores", () => {
    expect([roles.REVIEW, roles.REVIEW_HARDWARE_ONLY, roles.REVIEW_SOFTWARE_ONLY]).toEqual(["reviewer", "reviewer_hardware_only", "reviewer_software_only"]);
  });

  test("every grantable permission is a role the platform reads", () => {
    for (const permission of roles.REVIEWER_PERMISSIONS) expect(access.STAFF_ROLES).toContain(permission);
  });

  test("a queue scope reads the same from either file", () => {
    for (const list of [[], ["reviewer"], ["reviewer", "reviewer_hardware_only"], ["reviewer", "reviewer_software_only"]]) {
      expect(roles.reviewQueueScopeFor(list)).toBe(access.reviewQueueScopeFor(list));
    }
    expect(roles.reviewQueueScopeFor(undefined)).toBe("both");
  });

  test("the sample team log needs no translation", () => {
    const grants = ["reviewer", "second_pass", "reviewer_hardware_only", "helper"];
    expect(toPixlPermissions(grants)).toEqual(grants);
    expect(roleKeysForLog(grants)).toEqual(grants);
    expect(fromPixlPermission("reviewer")).toBe("reviewer");
  });

  test("a log row written with the old desk strings still reads", () => {
    expect(roleKeysForLog(["review", "review_hardware_only", "review_software_only"])).toEqual(["reviewer", "reviewer_hardware_only", "reviewer_software_only"]);
  });
});
