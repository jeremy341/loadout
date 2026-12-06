import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mayBootstrap } from "./bootstrap";

// The route matrix says /superadmin needs the "reviewer" role, like every page on the desk. The page and the action both call the desk's
// own requirePage("reviewer") now, after the secret switch and before the owner-or-admin check. Who may use it did not change.
const read = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");

describe("the /superadmin gates, in order", () => {
  for (const file of ["page.tsx", "actions.ts"]) {
    test(`${file}: secret switch, then the desk gate, then the platform lookup, then owner-or-admin`, () => {
      const source = read(file);
      const secret = source.search(/if \(!(?:bootstrapSecret\(\)|secret)\)/);
      const page = source.indexOf('await requirePage("reviewer")');
      const access = source.indexOf('await requireAccess("reviewer")');
      const owner = source.indexOf("if (!mayBootstrap(");
      expect(secret).toBeGreaterThanOrEqual(0);
      expect(page).toBeGreaterThan(secret);
      expect(access).toBeGreaterThan(page);
      expect(owner).toBeGreaterThan(access);
    });
  }

  test("the first guard call in the page is the one the route matrix reads: reviewer", () => {
    const first = read("page.tsx").match(/require(?:Access|Page)\(\s*((?:"[a-z_]*")|(?:\{[^}]*\}))?\s*\)/);
    expect(first?.[1]).toBe('"reviewer"');
  });

  test("who may use it is unchanged: an owner, or a holder of the admin marker, and nobody else", () => {
    expect(mayBootstrap({ isOwner: true, roles: [] })).toBe(true);
    expect(mayBootstrap({ isOwner: false, roles: ["reviewer", "admin"] })).toBe(true);
    expect(mayBootstrap({ isOwner: false, roles: ["reviewer"] })).toBe(false);
    expect(mayBootstrap({ isOwner: false, roles: ["helper", "fulfiller"] })).toBe(false);
    expect(mayBootstrap({ isOwner: false, roles: [] })).toBe(false);
  });
});
