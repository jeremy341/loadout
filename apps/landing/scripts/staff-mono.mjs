#!/usr/bin/env node
// Staff monochrome check: `bun run staff-mono`.
//
// The staff area (/reviewer) is strict black and white (.ulpi/design/staff-monochrome.md). This finds any colour with a hue in its
// stylesheets: a hex, rgb(), hsl() or oklch() value whose channels are not equal, or a named colour. The stylesheets must stay clean
// (exit 1). Screens may still carry hue in TSX (chart series, inline styles); those are listed as leaks to fix, and fail the run only
// with --strict. Dependency-free on purpose.
//
//   bun run staff-mono                check the stylesheets, list TSX leaks
//   bun run staff-mono -- --strict    fail on TSX leaks too
//   bun run staff-mono -- --root <dir> (landing app folder)
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const rootIndex = args.indexOf("--root");
const root = path.resolve(rootIndex >= 0 ? args[rootIndex + 1] : path.join(here, ".."));
const strict = args.includes("--strict");

/** Where the staff area lives (relative to apps/landing). */
const CSS_ROOTS = ["reviewer-dash", "app/(reviewer)"];
const TSX_ROOTS = ["reviewer-dash", "app/(reviewer)", "app/_components/reviewer"];
const SKIP_DIR = new Set(["node_modules", ".next", "__snapshots__"]);

const NAMED = /(?<![\w-])(red|orange|yellow|green|cyan|blue|purple|pink|magenta|violet|indigo|teal|lime|aqua|navy|maroon|olive|crimson|gold|coral|salmon|tomato|turquoise|fuchsia)(?![\w-])/gi;
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/g;
const FUNC = /(?<![\w-])(rgba?|hsla?|hwb|oklch|oklab|lab|lch)\(([^)]*)\)/gi;

function walk(dir, exts, out = []) {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (SKIP_DIR.has(name)) continue;
    const full = path.join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) walk(full, exts, out);
    else if (exts.test(name) && !/\.(test|spec)\.[a-z]+$/.test(name)) out.push(full);
  }
  return out;
}

/** Remove comments so prose such as "red" in a comment is not read as a colour. */
function strip(source, isCss) {
  let text = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  if (!isCss) text = text.replace(/(^|[^:])\/\/.*$/gm, (m, p) => p + " ".repeat(m.length - p.length));
  return text;
}

function hexHasHue(hex) {
  let h = hex.slice(1);
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
  const r = h.slice(0, 2);
  const g = h.slice(2, 4);
  const b = h.slice(4, 6);
  return !(r === g && g === b);
}

function numbers(body) {
  return body
    .replace(/\/.*$/, "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 3);
}

function funcHasHue(name, body) {
  const kind = name.toLowerCase();
  // A custom property inside means the value is a token; the token is checked where it is defined.
  if (/var\(|light-dark\(|color-mix\(/.test(body)) return false;
  const parts = numbers(body);
  if (parts.length < 3) return false;
  if (kind === "rgb" || kind === "rgba") {
    const [r, g, b] = parts.map((p) => (p.endsWith("%") ? parseFloat(p) * 2.55 : parseFloat(p)));
    return !(Math.abs(r - g) < 0.51 && Math.abs(g - b) < 0.51);
  }
  if (kind === "hsl" || kind === "hsla" || kind === "hwb") {
    const sat = parseFloat(parts[1]);
    return kind === "hwb" ? !(Math.abs(parseFloat(parts[1]) + parseFloat(parts[2]) - 100) < 0.01) : sat > 0.01;
  }
  // oklch, lch, oklab, lab: chroma (or a, b) must be zero.
  if (kind === "oklch" || kind === "lch") return parseFloat(parts[1]) > 0.0005;
  return Math.abs(parseFloat(parts[1])) > 0.0005 || Math.abs(parseFloat(parts[2])) > 0.0005;
}

function scan(file, isCss) {
  const text = strip(readFileSync(file, "utf8"), isCss);
  const found = [];
  const lines = text.split("\n");
  lines.forEach((line, index) => {
    for (const m of line.matchAll(HEX)) if (hexHasHue(m[0])) found.push({ line: index + 1, value: m[0] });
    for (const m of line.matchAll(FUNC)) if (funcHasHue(m[1], m[2])) found.push({ line: index + 1, value: m[0] });
    // Named colours only count where a colour can sit: a declaration in CSS, a quoted value in TSX.
    // In CSS, attribute selectors such as [data-tone="yellow"] are names, not colours: quoted text is dropped.
    const target = isCss ? (line.includes(":") ? line.slice(line.indexOf(":")).replace(/"[^"]*"|'[^']*'/g, '""') : "") : (line.match(/["'`][^"'`]*["'`]/g) ?? []).join(" ");
    if (isCss && /^\s*(?:--[\w-]+|content|font-family|animation-name|grid-area|counter-\w+)\s*:/.test(line) && !/color|background|border|outline|fill|stroke|shadow/.test(line)) return;
    for (const m of target.matchAll(NAMED)) {
      if (!isCss && !/(color|fill|stroke|background|border)/i.test(line)) continue;
      found.push({ line: index + 1, value: m[0] });
    }
  });
  return found;
}

let cssFailures = 0;
for (const rel of CSS_ROOTS) {
  for (const file of walk(path.join(root, rel), /\.css$/)) {
    for (const hit of scan(file, true)) {
      cssFailures++;
      console.log(`CSS  ${path.relative(root, file)}:${hit.line}  ${hit.value}`);
    }
  }
}

let tsxLeaks = 0;
for (const rel of TSX_ROOTS) {
  for (const file of walk(path.join(root, rel), /\.(tsx?|jsx?)$/)) {
    for (const hit of scan(file, false)) {
      tsxLeaks++;
      console.log(`TSX  ${path.relative(root, file)}:${hit.line}  ${hit.value}`);
    }
  }
}

console.log(`\nStaff monochrome: ${cssFailures} hue(s) in stylesheets, ${tsxLeaks} in TSX (chart and inline colours; screens fix these).`);
if (cssFailures > 0 || (strict && tsxLeaks > 0)) {
  console.log("FAIL.");
  process.exit(1);
}
console.log("PASS.");
