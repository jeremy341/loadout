import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { compare, countByRule, lowerBaseline, main, parseCss, scanSource } from "./design-debt.mjs";

const count = (file: string, text: string, rule: string) => scanSource(file, text).filter((f) => f.rule === rule).length;
const CSS = "app/_components/platform/x.css";
const TSX = "app/_components/platform/X.tsx";

describe("raw colours", () => {
  test("counts hex and functional colours in rules", () => {
    expect(count(CSS, ".a { color: #fff; background: rgb(0 0 0 / 50%); border-color: hsl(10 20% 30%) }", "raw-colour")).toBe(3);
    expect(count(CSS, ".a { color: var(--pf-fg); fill: url(#grad) }", "raw-colour")).toBe(0);
  });
  test("token definitions and token files are exempt, other custom properties are not", () => {
    expect(count(CSS, ".pf { --pf-bg: #222627; }", "raw-colour")).toBe(0);
    expect(count(CSS, ".pf { --mine: #222627; }", "raw-colour")).toBe(1);
    expect(count("styles/platform/tokens.css", ".pf { --mine: #222627; color: #fff }", "raw-colour")).toBe(0);
  });
  test("comments are ignored", () => {
    expect(count(CSS, "/* #fff and rgb(1,2,3) */\n.a { color: var(--pf-fg) }", "raw-colour")).toBe(0);
  });
  test("script strings are counted, anchors are not", () => {
    expect(count(TSX, 'const s = { color: "#ff00aa" };', "raw-colour")).toBe(1);
    expect(count(TSX, '<a href="#main-content">skip</a>', "raw-colour")).toBe(0);
  });
  test("a raw hex added to a fixture raises the count and fails the check", () => {
    const clean = ".a { color: var(--pf-fg); }\n";
    const dirty = `${clean}.b { color: #123456; }\n`;
    const before = countByRule(scanSource(CSS, clean));
    const after = countByRule(scanSource(CSS, dirty));
    expect(after["raw-colour"]).toBe(before["raw-colour"] + 1);
    expect(compare(after, before).find((r) => r.id === "raw-colour")?.status).toBe("rose");
  });
});

describe("other rules", () => {
  test("font-family outside the token layer", () => {
    expect(count(CSS, ".a { font-family: monospace }", "font-family")).toBe(1);
    expect(count(CSS, ".a { font-family: var(--font-ui), monospace; font: 600 16px var(--font-pixel-base) }", "font-family")).toBe(0);
    expect(count(CSS, "@font-face { font-family: 'X'; src: url(x.woff2) }", "font-family")).toBe(0);
    expect(count(TSX, 'const s = { fontFamily: "Arial" };', "font-family")).toBe(1);
  });
  test("shadows and radii", () => {
    expect(count(CSS, ".a { box-shadow: 0 3px 0 var(--pf-edge); border-radius: 0 }", "shadow-radius")).toBe(0);
    expect(count(CSS, ".a { box-shadow: 0 8px 24px rgba(0,0,0,.4) }", "shadow-radius")).toBe(1);
    expect(count(CSS, ".a { border-radius: 8px }", "shadow-radius")).toBe(1);
    expect(count(CSS, ".a { border-top-left-radius: 50%; box-shadow: none }", "shadow-radius")).toBe(0);
  });
  test("breakpoints outside the list", () => {
    expect(count(CSS, "@media (min-width: 900px) { .a { color: red } }", "breakpoint")).toBe(0);
    expect(count(CSS, "@media (max-width: 599px) { .a { color: red } }", "breakpoint")).toBe(1);
    expect(count(CSS, "@media (width >= 777px) and (prefers-reduced-motion: reduce) { .a { color: red } }", "breakpoint")).toBe(1);
  });
  test("z-index literals", () => {
    expect(count(CSS, ".a { z-index: 2 } .b { z-index: var(--pf-z-modal) } .c { z-index: 9999 }", "z-index")).toBe(1);
  });
  test("ambient motion is allowed only inside components/brand", () => {
    const css = ".a { animation: drift 8s linear infinite }";
    expect(count(CSS, css, "ambient-motion")).toBe(1);
    expect(count("components/brand/koi.css", css, "ambient-motion")).toBe(0);
    expect(count(CSS, ".a { animation: fade 200ms ease 1 }", "ambient-motion")).toBe(0);
    expect(count(TSX, "const tick = () => requestAnimationFrame(tick);", "ambient-motion")).toBe(1);
    expect(count("components/brand/Koi.tsx", "<canvas ref={r} />", "ambient-motion")).toBe(0);
  });
  test("the 3D creation pencil is the only exempt file outside brand", () => {
    const frame = "const tick = () => requestAnimationFrame(tick);";
    expect(count("components/effects/creation/pencil-scene.ts", frame, "ambient-motion")).toBe(0);
    expect(count("components/effects/creation/CreationSlip.tsx", frame, "ambient-motion")).toBe(1);
    expect(count("components/effects/creation/other-scene.ts", frame, "ambient-motion")).toBe(1);
  });
  test("status colours name a literal in an error or success context", () => {
    expect(count(CSS, ".pf-error { color: #f00 }", "status-colour")).toBe(1);
    expect(count(CSS, ".pf-error { color: var(--pf-err) }", "status-colour")).toBe(0);
    expect(count(CSS, ".card { color: #f00 }", "status-colour")).toBe(0);
  });
  test("brand imports", () => {
    const imp = 'import { Koi } from "@/components/brand/Koi";';
    expect(count("app/(platform)/dashboard/page.tsx", imp, "brand-import")).toBe(1);
    expect(count("components/ui/Button.tsx", 'import { Koi } from "../brand/Koi";', "brand-import")).toBe(1);
    expect(count("components/shell/Topbar.tsx", imp, "brand-import")).toBe(0);
  });
  test("signage needs uppercase and tracking in the same rule", () => {
    expect(count(CSS, ".a { text-transform: uppercase; letter-spacing: 0.14em }", "signage")).toBe(1);
    expect(count(CSS, ".a { text-transform: uppercase } .b { letter-spacing: 0.1em }", "signage")).toBe(0);
    expect(count(CSS, ".a { text-transform: uppercase; letter-spacing: normal }", "signage")).toBe(0);
    expect(count("components/brand/x.css", ".a { text-transform: uppercase; letter-spacing: 0.14em }", "signage")).toBe(0);
  });
});

describe("parser", () => {
  test("keeps line numbers and survives url(data:...;) and strings", () => {
    const { decls } = parseCss('.a {\n  background: url("data:image/svg+xml;utf8,<svg/>");\n  content: "};";\n  color: #fff;\n}\n');
    expect(decls.map((d) => [d.prop, d.line])).toEqual([["background", 2], ["content", 3], ["color", 4]]);
  });
});

describe("baseline handling", () => {
  test("update only lowers", () => {
    const counts = { ...countByRule([]), "raw-colour": 5, breakpoint: 1 };
    const next: Record<string, number> = lowerBaseline(counts, { "raw-colour": 3, breakpoint: 4 });
    expect(next["raw-colour"]).toBe(3);
    expect(next.breakpoint).toBe(1);
  });

  test("command: passes, fails when a hex is added, update never raises", () => {
    const root = mkdtempSync(path.join(tmpdir(), "design-debt-"));
    try {
      const dir = path.join(root, "app/_components/platform");
      mkdirSync(dir, { recursive: true });
      const css = path.join(dir, "a.css");
      const baseline = path.join(root, "design-debt-baseline.json");
      const quiet = () => {};
      const args = ["--root", root, "--baseline", baseline];
      writeFileSync(css, ".a { color: #111111; }\n");

      expect(main(args, quiet)).toBe(2);
      expect(main([...args, "--update"], quiet)).toBe(0);
      expect(JSON.parse(readFileSync(baseline, "utf8")).counts["raw-colour"]).toBe(1);
      expect(main(args, quiet)).toBe(0);

      writeFileSync(css, ".a { color: #111111; }\n.b { color: #222222; }\n");
      const out: string[] = [];
      expect(main(args, (m: string) => out.push(m))).toBe(1);
      expect(out.join("\n")).toContain("RISE");
      expect(main([...args, "--update"], quiet)).toBe(1);
      expect(JSON.parse(readFileSync(baseline, "utf8")).counts["raw-colour"]).toBe(1);

      writeFileSync(css, ".a { color: var(--pf-fg); }\n");
      expect(main([...args, "--update"], quiet)).toBe(0);
      expect(JSON.parse(readFileSync(baseline, "utf8")).counts["raw-colour"]).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
