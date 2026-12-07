import { describe, expect, test } from "bun:test";
import { adminRefusal } from "./admin-gate";

const ADMIN = "U0123456789";
const OTHER = "U9876543210";

async function answer(response: Response | null) {
  return response ? { status: response.status, body: await response.json() } : null;
}

describe("adminRefusal", () => {
  test("an unset or empty admin list is a 503, the same as the helper list", async () => {
    expect(await answer(adminRefusal("r1", ADMIN, undefined))).toEqual({ status: 503, body: { error: "admin_list_not_configured" } });
    expect(await answer(adminRefusal("r1", ADMIN, ""))).toEqual({ status: 503, body: { error: "admin_list_not_configured" } });
  });

  test("a list of only malformed ids counts as empty", async () => {
    expect((await answer(adminRefusal("r1", ADMIN, "nope,C0123456789")))?.status).toBe(503);
  });

  test("a person who is not in the list is refused with 403 forbidden", async () => {
    expect(await answer(adminRefusal("r1", OTHER, ADMIN))).toEqual({ status: 403, body: { error: "forbidden" } });
  });

  test("a listed admin may continue, including when they are not the first id", () => {
    expect(adminRefusal("r1", OTHER, `${ADMIN}, ${OTHER}`)).toBeNull();
    expect(adminRefusal("r1", ADMIN, ADMIN)).toBeNull();
  });

  test("the refusal carries the request id", () => {
    expect(adminRefusal("req-42", OTHER, ADMIN)?.headers.get("x-request-id")).toBe("req-42");
  });
});
