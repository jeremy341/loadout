import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const script = path.join(import.meta.dir, "staff-palette.mjs");
const roots: string[] = [];
afterAll(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

// Runs the check over a throwaway app folder holding only these files.
function run(files: Record<string, string>) {
  const root = mkdtempSync(path.join(tmpdir(), "staff-palette-"));
  roots.push(root);
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(path.join(root, path.dirname(name)), { recursive: true });
    writeFileSync(path.join(root, name), body);
  }
  return spawnSync(process.execPath, [script, "--strict", "--root", root], { encoding: "utf8" });
}

describe("staff palette check", () => {
  test("passes palette colours in tokens.css and text that only looks like a colour", () => {
    const result = run({
      "reviewer-dash/app/_ui/tokens.css": ".admin-shell { --fg: light-dark(#1a1714, #e9ebe7); }\n",
      "reviewer-dash/app/a.tsx": '<Input placeholder="#100003" />\n<Badge outline>{level === "blue" ? "unscored" : level}</Badge>\nconst R = /react error #441/i;\n',
    });
    expect(result.status).toBe(0);
  });

  test("allows a chart series colour on a series token in tokens.css only", () => {
    const tokens = "reviewer-dash/app/_ui/tokens.css";
    expect(run({ [tokens]: ".admin-shell { }\n.a {\n  --series-blue: light-dark(#1f6fd0, #338ced);\n}\n" }).status).toBe(0);
    expect(run({ [tokens]: ".a {\n  --accent: #1f6fd0;\n}\n" }).status).toBe(1);
    expect(run({ [tokens]: ".a {\n  --series-blue: #ff00aa;\n}\n" }).status).toBe(1);
    expect(run({ "reviewer-dash/app/b.css": ".a {\n  --series-blue: #1f6fd0;\n}\n" }).status).toBe(1);
  });

  test("still fails a stray colour", () => {
    expect(run({ "reviewer-dash/app/_ui/tokens.css": ".a { --x: #ff00aa; }\n" }).status).toBe(1);
    expect(run({ "reviewer-dash/app/b.css": ".a { color: #1a1714; }\n" }).status).toBe(1);
    expect(run({ "reviewer-dash/app/c.tsx": '<p style={{ color: "#ff00aa" }} />\n' }).status).toBe(1);
    expect(run({ "reviewer-dash/app/d.tsx": '<p style={{ color: "blue" }} />\n' }).status).toBe(1);
  });
});
