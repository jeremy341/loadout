#!/usr/bin/env node
// Staff palette check: `bun run staff-palette`.
//
// The staff area (/reviewer) wears LOADOUT's own colours on Orchard UI's layout (.ulpi/design/reviewer-orchard-layout.md). Every colour
// with a hue in its stylesheets must come from LOADOUT's palette (chart series colours excepted, see SERIES), and only tokens.css may
// write one out: every other stylesheet reads the tokens. Grays (black or white at any alpha, for shadows) are always fine. Named
// colours are not. The stylesheets must stay clean (exit 1). Screens may still carry literal colours in TSX; those are listed as leaks
// to fix, and fail the run only with --strict.
// Dependency-free on purpose.
//
//   bun run staff-palette                check the stylesheets, list TSX leaks
//   bun run staff-palette -- --strict    fail on TSX leaks too
//   bun run staff-palette -- --root <dir> (landing app folder)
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

/** LOADOUT's palette: docs/design/system/design-system.md (homepage and Docs) and ui-theme.md (Field Zine, status and track colours). */
const PALETTE = new Set([
  // Dark: canvas, plates, sunk paper, panels, rules, text, accents
  "#222627", "#2c3132", "#303536", "#282d2e", "#262a2b", "#1c2021", "#373d3e", "#3a4042", "#4a5254", "#16191a",
  "#e9ebe7", "#b4bbb8", "#a7aeab", "#5e9ef4", "#6fc2bb", "#5fb8a8", "#e58a63", "#f1ae89",
  // Light: page, paper, ink, rust, yellow
  "#ddd3bf", "#e9dfc9", "#cfc4ac", "#fbf3e4", "#eee5d5", "#f3e9d4", "#fbfaf5", "#1a1714", "#463f34", "#6b6354",
  "#c4491f", "#8a3413", "#e3c26b", "#2b68ba", "#1b4f96", "#287262", "#1d5c4f", "#7f5f0c", "#5e450c",
  // Status (Field Zine): ok, warn, error in light and dark
  "#285030", "#664200", "#8a1f1f", "#9fd8a8", "#e3b341", "#ff9b8a",
  // Derived for contrast (reviewer-orchard-layout.md, Tokens): the dark control edge and the light faint text
  "#868e8b", "#5c5446",
]);
// Chart series colours. LOADOUT's palette has no five hues that stay apart in a chart, for full colour vision or without it, so
// these are allowed on their own --series-* tokens in tokens.css and nowhere else.
const SERIES = new Set(["#1f6fd0", "#338ced", "#d35a17", "#e76624", "#008f73", "#00a888", "#a87200", "#d28e05", "#6a4ce2", "#9887ef"]);
const SERIES_TOKEN = /^\s*--series-[a-z]+\s*:/;
const TOKEN_FILE = /(^|\/)tokens\.css$/;

const NAMED = /(?<![\w-])(red|orange|yellow|green|cyan|blue|purple|pink|magenta|violet|indigo|teal|lime|aqua|navy|maroon|olive|crimson|gold|coral|salmon|tomato|turquoise|fuchsia)(?![\w-])/gi;
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/g;
const FUNC = /(?<![\w-])(rgba?|hsla?|hwb|oklch|oklab|lab|lch)\(([^)]*)\)/gi;

const SPEC_FILE = /\.(test|spec)\.[a-z]+$/;

function listDir(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function walk(dir, exts, out = []) {
  for (const name of listDir(dir).filter((entry) => !SKIP_DIR.has(entry))) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, exts, out);
    else if (exts.test(name) && !SPEC_FILE.test(name)) out.push(full);
  }
  return out;
}

/** Remove comments so prose such as "red" in a comment is not read as a colour. */
function strip(source, isCss) {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  return isCss ? text : text.replace(/(^|[^:])\/\/.*$/gm, (m, p) => p + " ".repeat(m.length - p.length));
}

/** #abc, #abcd, #aabbcc and #aabbccdd as #aabbcc. */
function longHex(hex) {
  const h = hex.slice(1).toLowerCase();
  const full = h.length <= 4 ? [...h].map((c) => c + c).join("") : h;
  return `#${full.slice(0, 6)}`;
}

function hexHasHue(hex) {
  const h = longHex(hex);
  return !(h.slice(1, 3) === h.slice(3, 5) && h.slice(3, 5) === h.slice(5, 7));
}

function numbers(body) {
  return body
    .replace(/\/.*$/, "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 3);
}

const channel = (part) => (part.endsWith("%") ? parseFloat(part) * 2.55 : parseFloat(part));
const near = (a, b, within) => Math.abs(a - b) < within;

/** Per colour function: does a value with these three parts have a hue? */
const HUE_OF = {
  rgb: (parts) => {
    const [r, g, b] = parts.map(channel);
    return !(near(r, g, 0.51) && near(g, b, 0.51));
  },
  hsl: (parts) => parseFloat(parts[1]) > 0.01,
  hwb: (parts) => !near(parseFloat(parts[1]) + parseFloat(parts[2]), 100, 0.01),
  // oklch and lch: the chroma must be zero. oklab and lab: a and b must be zero.
  lch: (parts) => parseFloat(parts[1]) > 0.0005,
  lab: (parts) => Math.abs(parseFloat(parts[1])) > 0.0005 || Math.abs(parseFloat(parts[2])) > 0.0005,
};
HUE_OF.rgba = HUE_OF.rgb;
HUE_OF.hsla = HUE_OF.hsl;
HUE_OF.oklch = HUE_OF.lch;
HUE_OF.oklab = HUE_OF.lab;

/** A custom property inside means the value is a token; the token is checked where it is defined. */
const TOKEN_REF = /var\(|light-dark\(|color-mix\(/;

function funcHasHue(name, body) {
  const parts = numbers(body);
  if (TOKEN_REF.test(body) || parts.length < 3) return false;
  return HUE_OF[name.toLowerCase()](parts);
}

/** rgb(r g b / a) written from a palette colour (a palette ink at low alpha, for hairlines) is the palette colour. */
function rgbHex(body) {
  const parts = numbers(body);
  if (parts.length < 3 || parts.some((p) => p.endsWith("%"))) return null;
  return `#${parts.map((p) => Math.round(parseFloat(p)).toString(16).padStart(2, "0")).join("")}`;
}

/** rgb() and rgba() written from an allowed palette colour. */
function paletteRgb(match, allowed) {
  return /^rgba?$/i.test(match[1]) && allowed(rgbHex(match[2]));
}

/** Hex and functional colours on one line that are not allowed there. */
function literalHits(line, allowed) {
  const hexes = [...line.matchAll(HEX)].map((m) => m[0]).filter((hex) => hexHasHue(hex) && !allowed(longHex(hex)));
  const funcs = [...line.matchAll(FUNC)].filter((m) => funcHasHue(m[1], m[2]) && !paletteRgb(m, allowed)).map((m) => m[0]);
  return [...hexes, ...funcs];
}

const NOT_A_COLOUR_PROP = /^\s*(?:--[\w-]+|content|font-family|animation-name|grid-area|counter-\w+)\s*:/;
const COLOUR_WORD = /color|background|border|outline|fill|stroke|shadow/i;

/** In CSS a named colour counts only in a declaration's value. Attribute selectors such as [data-tone="yellow"] are names, not colours:
    quoted text is dropped. */
function namedInCss(line) {
  const skipped = !line.includes(":") || (NOT_A_COLOUR_PROP.test(line) && !COLOUR_WORD.test(line));
  if (skipped) return [];
  const value = line.slice(line.indexOf(":")).replace(/"[^"]*"|'[^']*'/g, '""');
  return [...value.matchAll(NAMED)].map((m) => m[0]);
}

/** In TSX a named colour counts only in a quoted value on a line about colour. */
function namedInTsx(line) {
  if (!COLOUR_WORD.test(line)) return [];
  return [...(line.match(/["'`][^"'`]*["'`]/g) ?? []).join(" ").matchAll(NAMED)].map((m) => m[0]);
}

// Text in TSX that looks like a colour and is not one: an example in a placeholder, a value being compared with (a trust level called
// "blue") and React's numbered errors.
const NOT_PAINT = /placeholder="[^"]*"|[=!]==\s*"[^"]*"|\berror #\d+/gi;

function scan(file, isCss) {
  const text = strip(readFileSync(file, "utf8"), isCss);
  const tokens = isCss && TOKEN_FILE.test(file.split(path.sep).join("/")); // Windows paths use backslashes
  // In tokens.css a hued colour must be in the palette, or a series colour on a --series-* token; anywhere else it must not be
  // written out at all.
  const allowedOn = (line) => (hex) => tokens && hex !== null && (PALETTE.has(hex) || (SERIES_TOKEN.test(line) && SERIES.has(hex)));
  const named = isCss ? namedInCss : namedInTsx;
  const painted = isCss ? text : text.replace(NOT_PAINT, "");
  return painted.split("\n").flatMap((line, index) => [...literalHits(line, allowedOn(line)), ...named(line)].map((value) => ({ line: index + 1, value })));
}

/** Print every hit under the roots and return how many there were. */
function report(roots, exts, isCss, label) {
  const hits = roots.flatMap((rel) => walk(path.join(root, rel), exts).flatMap((file) => scan(file, isCss).map((hit) => ({ file, ...hit }))));
  for (const hit of hits) console.log(`${label}  ${path.relative(root, hit.file)}:${hit.line}  ${hit.value}`);
  return hits.length;
}

const cssFailures = report(CSS_ROOTS, /\.css$/, true, "CSS");
const tsxLeaks = report(TSX_ROOTS, /\.(tsx?|jsx?)$/, false, "TSX");

console.log(`\nStaff palette: ${cssFailures} colour(s) off the palette or outside tokens.css, ${tsxLeaks} literal colour(s) in TSX (screens fix these).`);
if (cssFailures > 0 || (strict && tsxLeaks > 0)) {
  console.log("FAIL.");
  process.exit(1);
}
console.log("PASS.");
