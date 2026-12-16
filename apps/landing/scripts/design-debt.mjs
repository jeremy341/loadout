#!/usr/bin/env node
// Design-debt check: `bun run design-debt` (also a step in the Landing quality job in CI).
//
// Counts the patterns the participant platform is trying to leave behind (raw colours, stray fonts, odd shadows and
// radii, off-list breakpoints, loose z-index values, ambient animation, status colours that skip the semantic
// tokens, brand imports from the wrong place, uppercase signage) and compares each count with the committed
// baseline in design-debt-baseline.json. A count may fall but never rise. Dependency-free on purpose.
//
//   bun run design-debt                 check against the baseline (exit 1 when any count rose)
//   bun run design-debt -- --update     lower the baseline to today's counts (never raises a rule that exists)
//   bun run design-debt -- --list <id>  print every finding for one rule as file:line
//   options: --root <dir> (landing app folder), --baseline <file>
//
// The rules and their allow-lists are written out in docs/development/quality-integrations.md.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BRAND_IMPORT_ALLOWLIST } from "../components/brand/allowed-importers.mjs";

/** Folders (relative to apps/landing) that hold participant platform sources. Missing folders are skipped. */
export const SCAN_ROOTS = ["app/_components/platform", "app/(platform)", "components", "features", "styles/platform"];
const SOURCE_EXT = /\.(css|tsx?|jsx?|mjs)$/;
const SKIP_FILE = /\.(test|spec)\.[a-z]+$/;
const SKIP_DIR = new Set(["node_modules", ".next", "__snapshots__"]);

/** Breakpoints the platform stylesheets may use (the list in docs/design/system/design-system.md, Layout). */
export const ALLOWED_BREAKPOINTS = new Set([360, 370, 560, 639, 640, 700, 800, 820, 900, 1024, 1080, 1100, 1359, 1360, 1420]);
/** z-index literals that are not debt. Bigger layers come from a token. */
export const ALLOWED_Z_INDEX = new Set([-1, 0, 1, 2, 10]);
/** Radius tokens that are not debt: square, the 2px input corner, a circle, or a token. */
const ALLOWED_RADIUS = new Set(["0", "0px", "2px", "50%", "inherit", "initial", "unset"]);
/** Offsets and spreads of the hard, zero-blur shadows the design system allows. */
const ALLOWED_SHADOW_OFFSETS = new Set([0, 3, 6]);
const ALLOWED_SHADOW_SPREADS = new Set([0, 1, 2, 3]);

/** Only these importers may import components/brand (path relative to apps/landing; a trailing slash means a folder). Pages are added in components/brand/allowed-importers.mjs. */
export const BRAND_IMPORTERS = ["components/brand/", "components/shell/", ...BRAND_IMPORT_ALLOWLIST];
/** Folders where ambient motion and uppercase signage are the point. */
const BRAND_HOMES = ["components/brand/"];
/** One file outside components/brand is exempt from the ambient-motion rule: the 3D creation pencil. Its requestAnimationFrame loop is finite (it ends when the name is written) and runs only after a project is created. The exemption itself still needs the owner's confirmation. Nothing else is exempt. */
const AMBIENT_EXEMPT_FILES = new Set(["components/effects/creation/pencil-scene.ts"]);
const SIGNAGE_HOMES = ["components/brand/", "components/ui/Label"];
/** Token files may define raw colours and font stacks. Custom properties named --pf-* are the token layer too. */
const TOKEN_FILE = /(^|\/)tokens?\.css$/;
const TOKEN_PROP = /^--pf-/;

export const RULES = [
  { id: "raw-colour", title: "Raw colour literals (hex, rgb, hsl) outside token files" },
  { id: "font-family", title: "Font family set outside the token layer" },
  { id: "shadow-radius", title: "box-shadow or border-radius outside the allow-list" },
  { id: "breakpoint", title: "Media-query breakpoint outside the documented list" },
  { id: "z-index", title: "z-index literal outside the allow-list" },
  { id: "ambient-motion", title: "Ambient animation outside components/brand" },
  { id: "status-colour", title: "Status colour (error, success, warning) outside semantic tokens" },
  { id: "brand-import", title: "components/brand imported outside the allow-list" },
  { id: "signage", title: "Uppercase plus letter-spacing signage outside brand and label components" },
];

const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/g;
const COLOUR_FN = /(?<![\w-])(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch)\(/g;
const STATUS_WORD = /(?:^|[^a-z])(?:err|error|danger|invalid|fail|failed|success|ok|warn|warning|alert|negative|positive)(?![a-z])/i;

const startsWithAny = (file, homes) => homes.some((home) => file.startsWith(home) || file.includes(`/${home}`));

/** Blank out block comments but keep every newline, so line numbers still match the file. */
function blankBlockComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

function splitTopLevel(value, separator) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of value) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === separator && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** Walks CSS once and returns its declarations (with selector and at-rule context), style blocks and @media preludes. */
export function parseCss(text) {
  const src = blankBlockComments(text);
  const lineAt = lineIndex(src);
  const stack = [];
  const decls = [];
  const blocks = [];
  const medias = [];
  let buf = "";
  let bufStart = -1;
  let quote = null;
  let parens = 0;

  const emitDecl = () => {
    const raw = buf.trim();
    if (raw && stack.length) {
      const colon = raw.indexOf(":");
      if (colon > 0) {
        const decl = {
          prop: raw.slice(0, colon).trim().toLowerCase(),
          value: raw.slice(colon + 1).trim(),
          line: lineAt(bufStart),
          selector: stack.filter((s) => !s.prelude.startsWith("@")).map((s) => s.prelude).join(" "),
          atRules: stack.filter((s) => s.prelude.startsWith("@")).map((s) => s.prelude),
        };
        decls.push(decl);
        stack[stack.length - 1].decls.push(decl);
      }
    }
    buf = "";
    bufStart = -1;
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      buf += ch;
      if (ch === "\\") buf += src[++i] ?? "";
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      if (bufStart < 0) bufStart = i;
      buf += ch;
      continue;
    }
    if (ch === "(") parens++;
    if (ch === ")") parens = Math.max(0, parens - 1);
    if (parens > 0 && ch !== "(" && ch !== ")") {
      if (bufStart < 0 && !/\s/.test(ch)) bufStart = i;
      buf += ch;
      continue;
    }
    if (ch === "{") {
      const prelude = buf.trim();
      const entry = { prelude, line: lineAt(bufStart < 0 ? i : bufStart), decls: [] };
      if (/^@media\b/i.test(prelude)) medias.push({ prelude, line: entry.line });
      stack.push(entry);
      buf = "";
      bufStart = -1;
    } else if (ch === ";") {
      emitDecl();
    } else if (ch === "}") {
      emitDecl();
      const done = stack.pop();
      if (done && !done.prelude.startsWith("@")) blocks.push(done);
    } else {
      if (bufStart < 0 && !/\s/.test(ch)) bufStart = i;
      buf += ch;
    }
  }
  return { decls, blocks, medias };
}

function breakpointsIn(prelude) {
  const found = [];
  const px = (n, unit) => Math.round(Number(n) * (unit === "px" ? 1 : 16));
  for (const m of prelude.matchAll(/(?:min|max)-width\s*:\s*([\d.]+)(px|r?em)/gi)) found.push(px(m[1], m[2].toLowerCase()));
  for (const m of prelude.matchAll(/width\s*(?:<=|>=|<|>)\s*([\d.]+)(px|r?em)/gi)) found.push(px(m[1], m[2].toLowerCase()));
  for (const m of prelude.matchAll(/([\d.]+)(px|r?em)\s*(?:<=|>=|<|>)\s*width/gi)) found.push(px(m[1], m[2].toLowerCase()));
  return found;
}

function shadowIsAllowed(value) {
  const v = value.trim().toLowerCase();
  if (/^(none|inherit|initial|unset|revert)$/.test(v) || /^var\([^)]*\)$/.test(v)) return true;
  return splitTopLevel(value, ",").every((layer) => {
    if (/^var\([^)]*\)$/i.test(layer.trim())) return true;
    const stripped = layer
      .replace(/(?:var|rgba?|hsla?|hwb|oklch|oklab|lab|lch|color-mix)\((?:[^()]|\([^()]*\))*\)/gi, " ")
      .replace(/#[0-9a-fA-F]+/g, " ")
      .replace(/\binset\b/gi, " ");
    const nums = [...stripped.matchAll(/-?\d*\.?\d+/g)].map((m) => Number(m[0]));
    if (nums.length < 2) return false;
    const [x, y, blur = 0, spread = 0] = nums;
    return blur === 0 && ALLOWED_SHADOW_OFFSETS.has(Math.abs(x)) && ALLOWED_SHADOW_OFFSETS.has(Math.abs(y)) && ALLOWED_SHADOW_SPREADS.has(Math.abs(spread));
  });
}

function radiusIsAllowed(value) {
  return value
    .toLowerCase()
    .split(/[\s/]+/)
    .filter(Boolean)
    .every((token) => ALLOWED_RADIUS.has(token) || /^var\(.*\)$/.test(token));
}

function fontFamilyIsAllowed(value) {
  const v = value.trim();
  return /^(inherit|initial|unset|revert)$/i.test(v) || /^var\(--/.test(v);
}

function fontShorthandIsAllowed(value) {
  return /var\(--[\w-]*font/i.test(value) || /^(inherit|initial|unset|revert)$/i.test(value.trim()) || /^(caption|icon|menu|message-box|small-caption|status-bar)$/i.test(value.trim());
}

function findLiterals(value) {
  const hits = [];
  for (const m of value.matchAll(HEX)) {
    if (value.slice(Math.max(0, m.index - 4), m.index) === "url(") continue;
    hits.push(m[0]);
  }
  for (const m of value.matchAll(COLOUR_FN)) hits.push(m[0]);
  return hits;
}

function scanCss(file, text) {
  const out = [];
  const add = (rule, line, snippet) => out.push({ rule, file, line, snippet: snippet.replace(/\s+/g, " ").slice(0, 120) });
  const { decls, blocks, medias } = parseCss(text);
  const isTokenFile = TOKEN_FILE.test(file);
  const inBrand = startsWithAny(file, BRAND_HOMES);

  for (const media of medias) {
    for (const width of breakpointsIn(media.prelude)) if (!ALLOWED_BREAKPOINTS.has(width)) add("breakpoint", media.line, `${media.prelude} (${width}px)`);
  }

  for (const d of decls) {
    if (d.atRules.some((a) => /^@font-face\b/i.test(a))) continue;
    const isCustom = d.prop.startsWith("--");
    const tokenDefinition = isTokenFile || (isCustom && TOKEN_PROP.test(d.prop));
    const text1 = `${d.prop}: ${d.value}`;

    if (!tokenDefinition) {
      const literals = findLiterals(d.value);
      const status = STATUS_WORD.test(`${d.selector} ${d.prop}`);
      for (let k = 0; k < literals.length; k++) {
        add("raw-colour", d.line, text1);
        if (status) add("status-colour", d.line, `${d.selector} { ${text1} }`);
      }
    }
    if (isCustom) continue;
    if (!isTokenFile) {
      if (d.prop === "font-family" && !fontFamilyIsAllowed(d.value)) add("font-family", d.line, text1);
      if (d.prop === "font" && !fontShorthandIsAllowed(d.value)) add("font-family", d.line, text1);
    }
    if (d.prop === "box-shadow" && !shadowIsAllowed(d.value)) add("shadow-radius", d.line, text1);
    if (/^(border(-[a-z]+)*-radius)$/.test(d.prop) && !radiusIsAllowed(d.value)) add("shadow-radius", d.line, text1);
    if (d.prop === "z-index" && /^-?\d+$/.test(d.value.trim()) && !ALLOWED_Z_INDEX.has(Number(d.value))) add("z-index", d.line, text1);
    if (!inBrand && (d.prop === "animation" || d.prop === "animation-iteration-count") && /\binfinite\b/i.test(d.value)) add("ambient-motion", d.line, text1);
  }

  if (!startsWithAny(file, SIGNAGE_HOMES)) {
    for (const block of blocks) {
      const upper = block.decls.find((d) => d.prop === "text-transform" && /^uppercase$/i.test(d.value.trim()));
      const tracked = block.decls.some((d) => d.prop === "letter-spacing" && !/^(0|0?\.0+\w*|normal|inherit|initial|unset)$/i.test(d.value.trim()));
      if (upper && tracked) add("signage", upper.line, `${block.prelude} { text-transform: uppercase; letter-spacing }`);
    }
  }
  return out;
}

/** Blank // and block comments in TS/JS but keep newlines. A // only counts as a comment at a line start or after space. */
function stripScriptComments(text) {
  return blankBlockComments(text).replace(/(^|[\s;,{}()])\/\/[^\n]*/g, (m, lead) => lead + " ".repeat(m.length - lead.length));
}

function scanScript(file, text) {
  const out = [];
  const add = (rule, line, snippet) => out.push({ rule, file, line, snippet: snippet.trim().replace(/\s+/g, " ").slice(0, 120) });
  const lines = stripScriptComments(text).split("\n");
  const inBrand = startsWithAny(file, BRAND_HOMES);
  const isTokenFile = TOKEN_FILE.test(file);
  const importerAllowed = BRAND_IMPORTERS.some((home) => file.startsWith(home));
  const dir = path.posix.dirname(file);

  lines.forEach((line, i) => {
    const n = i + 1;
    if (!isTokenFile) {
      const literals = [
        ...[...line.matchAll(/["'`(\s:,]#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6})(?![0-9a-zA-Z_-])/g)].map((m) => m[0]),
        ...[...line.matchAll(/["'`]#[0-9a-fA-F]{3,4}["'`]/g)].map((m) => m[0]),
        ...[...line.matchAll(COLOUR_FN)].map((m) => m[0]),
      ];
      const status = STATUS_WORD.test(line.replace(/["'`]#[0-9a-fA-F]+/g, ""));
      for (let k = 0; k < literals.length; k++) {
        add("raw-colour", n, line);
        if (status) add("status-colour", n, line);
      }
      const ff = line.match(/\bfontFamily\s*:\s*(["'`])([^"'`]*)\1/);
      if (ff && !fontFamilyIsAllowed(ff[2])) add("font-family", n, line);
    }
    const sh = line.match(/\bboxShadow\s*:\s*(["'`])([^"'`]*)\1/);
    if (sh && !shadowIsAllowed(sh[2])) add("shadow-radius", n, line);
    const br = line.match(/\bborderRadius\s*:\s*(?:(["'`])([^"'`]*)\1|(\d+))/);
    if (br && !radiusIsAllowed(br[2] ?? (br[3] === "0" ? "0" : `${br[3]}px`))) add("shadow-radius", n, line);
    const z = line.match(/\bzIndex\s*:\s*(-?\d+)\b/);
    if (z && !ALLOWED_Z_INDEX.has(Number(z[1]))) add("z-index", n, line);
    for (const m of line.matchAll(/\((?:min|max)-width\s*:\s*[\d.]+(?:px|r?em)\)/gi)) {
      for (const width of breakpointsIn(m[0])) if (!ALLOWED_BREAKPOINTS.has(width)) add("breakpoint", n, line);
    }
    if (!inBrand && !AMBIENT_EXEMPT_FILES.has(file)) {
      if (/\brequestAnimationFrame\s*\(/.test(line) || /<canvas\b/.test(line) || /createElement\(\s*["']canvas["']/.test(line)) add("ambient-motion", n, line);
      if (/\banimation(?:IterationCount)?\s*:\s*["'`][^"'`]*\binfinite\b/.test(line)) add("ambient-motion", n, line);
    }
    if (!importerAllowed) {
      for (const m of line.matchAll(/(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g)) {
        let spec = m[1];
        if (spec.startsWith("@/")) spec = spec.slice(2);
        else if (spec.startsWith(".")) spec = path.posix.join(dir, spec);
        if (/(^|\/)components\/brand(\/|$)/.test(spec)) add("brand-import", n, line);
      }
    }
  });
  return out;
}

/** Scans one file's text. `file` is a forward-slash path relative to apps/landing. */
export function scanSource(file, text) {
  return file.endsWith(".css") ? scanCss(file, text) : scanScript(file, text);
}

function walk(dir, base, files) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIR.has(name)) continue;
    const abs = path.join(dir, name);
    const st = statSync(abs);
    if (st.isDirectory()) walk(abs, base, files);
    else if (SOURCE_EXT.test(name) && !SKIP_FILE.test(name)) files.push(path.relative(base, abs).split(path.sep).join("/"));
  }
}

export function scanRoot(root) {
  const files = [];
  for (const scanRootDir of SCAN_ROOTS) {
    const abs = path.join(root, scanRootDir);
    if (existsSync(abs) && statSync(abs).isDirectory()) walk(abs, root, files);
  }
  files.sort();
  const findings = [];
  for (const file of files) findings.push(...scanSource(file, readFileSync(path.join(root, file), "utf8")));
  return { files, findings };
}

export function countByRule(findings) {
  const counts = Object.fromEntries(RULES.map((r) => [r.id, 0]));
  for (const f of findings) counts[f.rule]++;
  return counts;
}

/** Rules whose count is above the baseline (a rule missing from the baseline counts as zero allowed). */
export function compare(counts, baseline) {
  return RULES.map((rule) => {
    const base = baseline[rule.id];
    const current = counts[rule.id];
    const status = base === undefined ? "new" : current > base ? "rose" : current < base ? "lower" : "same";
    return { ...rule, base, current, status };
  });
}

/**
 * The baseline after `--update`: every existing rule keeps the smaller of its old and current count; a new rule is added.
 * @param {Record<string, number>} counts
 * @param {Record<string, number>} baseline
 * @returns {Record<string, number>}
 */
export function lowerBaseline(counts, baseline) {
  /** @type {Record<string, number>} */
  const next = {};
  for (const rule of RULES) {
    const base = baseline[rule.id];
    next[rule.id] = base === undefined ? counts[rule.id] : Math.min(base, counts[rule.id]);
  }
  return next;
}

function topFiles(findings, rule, limit) {
  const per = new Map();
  for (const f of findings) if (!rule || f.rule === rule) per.set(f.file, (per.get(f.file) ?? 0) + 1);
  return [...per.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit);
}

export function formatReport(rows, findings) {
  const idWidth = Math.max(...rows.map((r) => r.id.length));
  const lines = [`${"rule".padEnd(idWidth)}  ${"baseline".padStart(8)}  ${"now".padStart(6)}  ${"change".padStart(6)}  status`];
  for (const r of rows) {
    const change = r.base === undefined ? "n/a" : r.current - r.base > 0 ? `+${r.current - r.base}` : String(r.current - r.base);
    const label = r.status === "rose" ? "RISE" : r.status === "lower" ? "lower (run --update)" : r.status === "new" ? "not in baseline" : "ok";
    lines.push(`${r.id.padEnd(idWidth)}  ${String(r.base ?? "-").padStart(8)}  ${String(r.current).padStart(6)}  ${change.padStart(6)}  ${label}`);
  }
  lines.push("", "Top offending files (all rules):");
  for (const [file, n] of topFiles(findings, null, 10)) lines.push(`  ${String(n).padStart(5)}  ${file}`);
  const rose = rows.filter((r) => r.status === "rose" || r.status === "new");
  for (const r of rose) {
    lines.push("", `Where "${r.id}" is counted most (${r.title}):`);
    for (const [file, n] of topFiles(findings, r.id, 5)) lines.push(`  ${String(n).padStart(5)}  ${file}`);
    lines.push(`  Run: bun run design-debt -- --list ${r.id}`);
  }
  return lines.join("\n");
}

function readBaseline(file) {
  if (!existsSync(file)) return null;
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  return parsed.counts ?? {};
}

function writeBaseline(file, counts) {
  const body = {
    note: "Design-debt counts for the participant platform. A count may fall, never rise. Lower it with `bun run design-debt -- --update` in the same change that removes the debt. See docs/development/quality-integrations.md.",
    counts,
  };
  writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
}

/** Runs the check. Returns the process exit code and writes to `log`. */
export function main(argv, log = console.log) {
  const args = [...argv];
  const take = (flag) => {
    const i = args.indexOf(flag);
    if (i < 0) return undefined;
    const [, value] = args.splice(i, 2);
    return value;
  };
  const root = path.resolve(take("--root") ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const baselinePath = path.resolve(take("--baseline") ?? path.join(root, "design-debt-baseline.json"));
  const listRule = take("--list");
  const update = args.includes("--update");

  const { files, findings } = scanRoot(root);
  const counts = countByRule(findings);

  if (listRule) {
    if (!RULES.some((r) => r.id === listRule)) {
      log(`Unknown rule "${listRule}". Rules: ${RULES.map((r) => r.id).join(", ")}`);
      return 2;
    }
    for (const f of findings.filter((x) => x.rule === listRule)) log(`${f.file}:${f.line}  ${f.snippet}`);
    return 0;
  }

  const baseline = readBaseline(baselinePath);
  if (baseline === null) {
    if (!update) {
      log(`No baseline at ${baselinePath}. Create it with: bun run design-debt -- --update`);
      return 2;
    }
    writeBaseline(baselinePath, counts);
    log(`Wrote a new baseline from ${files.length} files.`);
    return 0;
  }

  const rows = compare(counts, baseline);
  log(`Design debt: scanned ${files.length} files.\n`);
  log(formatReport(rows, findings));
  const rose = rows.filter((r) => r.status === "rose");

  if (update) {
    writeBaseline(baselinePath, lowerBaseline(counts, baseline));
    log("\nBaseline lowered where counts fell. It is never raised.");
  }
  if (rose.length) {
    log(`\nFAIL: ${rose.map((r) => r.id).join(", ")} rose above the baseline. Remove the new debt; the baseline does not go up.`);
    return 1;
  }
  const missing = rows.filter((r) => r.status === "new");
  if (missing.length && !update) {
    log(`\nFAIL: ${missing.map((r) => r.id).join(", ")} not in the baseline. Run: bun run design-debt -- --update`);
    return 1;
  }
  const lower = rows.filter((r) => r.status === "lower");
  if (lower.length && !update) log("\nPASS. Counts fell: commit the lower baseline with `bun run design-debt -- --update`.");
  else log("\nPASS.");
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
