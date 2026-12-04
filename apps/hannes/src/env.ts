// Fail-closed environment parsing (SPEC §8.1).
//
// Two distinct behaviours, and the difference matters:
//   • a missing REQUIRED variable stops startup, with one line per problem;
//   • a missing FEATURE-GATE variable disables that feature, it never
//     silently allows it.

import { BRAND, PROGRAM } from "./config.js";

type Env = Record<string, string | undefined>;

const SlackIdRe = /^[UW][A-Z0-9]{5,20}$/;
const ChannelIdRe = /^[CGD][A-Z0-9]{5,}$/;

function raw(env: Env, key: string): string {
  return (env[key] ?? "").trim();
}

export function num(
  env: Env,
  key: string,
  fallback: number,
  bounds?: { min?: number; max?: number; clamp?: boolean },
): number {
  const v = raw(env, key);
  if (!v) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) {
    // A clamp-mode knob never throws, so this is the only signal that the value was wrong. Without it
    // a mistyped hour runs the digest at the default time and the deployment looks healthy.
    if (bounds?.clamp) {
      console.warn(`env ${key}=${JSON.stringify(v)} is not a number — using the default ${fallback}.`);
      return fallback;
    }
    throw new Error(`${key} must be a number, got ${JSON.stringify(v)}`);
  }
  if (bounds?.clamp) {
    if (bounds.min !== undefined && n < bounds.min) {
      console.warn(`env ${key}=${n} is below ${bounds.min} — clamped to ${bounds.min}.`);
      return bounds.min;
    }
    if (bounds.max !== undefined && n > bounds.max) {
      console.warn(`env ${key}=${n} is above ${bounds.max} — clamped to ${bounds.max}.`);
      return bounds.max;
    }
    return n;
  }
  if (bounds?.min !== undefined && n < bounds.min) throw new Error(`${key} must be >= ${bounds.min}`);
  if (bounds?.max !== undefined && n > bounds.max) throw new Error(`${key} must be <= ${bounds.max}`);
  return n;
}

function bool(env: Env, key: string, fallback: boolean): boolean {
  const v = raw(env, key).toLowerCase();
  if (!v) return fallback;
  if (["1", "true", "yes", "on"].includes(v)) return true;
  if (["0", "false", "no", "off"].includes(v)) return false;
  throw new Error(`${key} must be a boolean, got ${JSON.stringify(v)}`);
}

/**
 * Admin IDs. Present-but-empty is valid and means nobody is an admin.
 * A malformed entry is an error, not a silent drop — a typo here would
 * otherwise quietly hand admin power to nobody (or, worse, look like it worked).
 */
export function adminIds(env: Env = process.env): Set<string> {
  const out = new Set<string>();
  for (const part of raw(env, "SLACK_ADMIN_USER_IDS").split(",")) {
    const id = part.trim();
    if (!id) continue;
    if (!SlackIdRe.test(id)) {
      throw new Error(
        `${BRAND.name} cannot start: SLACK_ADMIN_USER_IDS contains a malformed ID (${JSON.stringify(id)})`,
      );
    }
    out.add(id);
  }
  return out;
}

export function isSlackAdmin(userId: string | null | undefined, env: Env = process.env): boolean {
  if (!userId) return false;
  return adminIds(env).has(userId);
}

function channel(env: Env, key: string): string | null {
  const v = raw(env, key);
  if (!v) return null;
  if (!ChannelIdRe.test(v)) {
    throw new Error(`${BRAND.name} cannot start: ${key} is not a channel ID (${JSON.stringify(v)})`);
  }
  return v;
}

export function httpsUrl(env: Env, key: string, fallback: string): string {
  const v = (env[key] ?? "").trim() || fallback;
  const clean = v.replace(/\/+$/, "");
  const insecure = !clean.startsWith("https://");
  if (insecure && !bool(env, "HANNES_ALLOW_INSECURE_DOCS", false)) {
    throw new Error(`${BRAND.name} cannot start: ${key} must be https:// (got ${JSON.stringify(v)})`);
  }
  if (insecure && env.NODE_ENV === "production") {
    throw new Error(`${BRAND.name} cannot start: ${key} may not be http:// in production`);
  }
  return clean;
}

export interface DocsConfig {
  baseUrl: string;
  landingUrl: string;
  indexPath: string;
  refreshMs: number;
  pageTtlMs: number;
  fetchPages: boolean;
  maxPageFetches: number;
  minScore: number;
  topK: number;
  maxChars: number;
  qaOverlap: number;
}

export interface RuntimeEnv {
  port: number;
  docs: DocsConfig;
  helpChannel: string | null;
  /** The main public channel, for the daily compact. Never a hardcoded id (§9.62). */
  mainChannel: string | null;
  shipsChannel: string | null;
  logsChannel: string | null;
  welcomeChannel: string | null;
  trainingChannel: string | null;
  apiKey: string | null;
  githubWebhookSecret: string | null;
  githubNotifyChannel: string | null;
  githubBranch: string;
  openrouterKey: string | null;
  braveKey: string | null;
  userToken: string | null;
  deleteEmoji: string;
  dmDailyLimit: number;
  compactHour: number;
  compactMinute: number;
  compactTz: string;
  logLevel: "debug" | "info" | "warn" | "error";
  admins: Set<string>;
}

/** Everything except the two Slack tokens, which live in `requireSlackEnv`. */
export function readEnv(env: Env = process.env): RuntimeEnv {
  // One source of truth for the site: config.PROGRAM.site. A second literal here is a URL that goes
  // stale the day the deployment moves.
  const docsBase = httpsUrl(env, "HANNES_DOCS_BASE_URL", PROGRAM.site);
  const landing = httpsUrl(env, "HANNES_LANDING_URL", PROGRAM.site);
  const logLevel = (raw(env, "HANNES_LOG_LEVEL") || "info") as RuntimeEnv["logLevel"];
  if (!["debug", "info", "warn", "error"].includes(logLevel)) {
    throw new Error(`HANNES_LOG_LEVEL must be debug|info|warn|error, got ${JSON.stringify(logLevel)}`);
  }
  return {
    port: num(env, "PORT", 3000, { min: 1, max: 65535 }),
    docs: {
      baseUrl: docsBase,
      landingUrl: landing,
      indexPath: docsBase + "/docs/search-index.json",
      refreshMs: num(env, "HANNES_DOCS_REFRESH_MINUTES", 360, { min: 1 }) * 60_000,
      pageTtlMs: num(env, "HANNES_DOCS_PAGE_TTL_MINUTES", 360, { min: 1 }) * 60_000,
      fetchPages: bool(env, "HANNES_DOCS_FETCH_PAGES", true),
      maxPageFetches: num(env, "HANNES_DOCS_MAX_PAGE_FETCHES", 3, { min: 0 }),
      minScore: num(env, "HANNES_DOCS_MIN_SCORE", 2.0),
      topK: num(env, "HANNES_DOCS_TOP_K", 6, { min: 1 }),
      maxChars: num(env, "HANNES_DOCS_MAX_CHARS", 12000, { min: 500 }),
      qaOverlap: num(env, "HANNES_QA_OVERLAP", 0.85, { min: 0.5, max: 1 }),
    },
    helpChannel: channel(env, "HANNES_HELP_CHANNEL"),
    mainChannel: channel(env, "HANNES_MAIN_CHANNEL"),
    shipsChannel: channel(env, "HANNES_SHIPS_CHANNEL"),
    logsChannel: channel(env, "HANNES_LOGS_CHANNEL_ID"),
    welcomeChannel: channel(env, "HANNES_WELCOME_CHANNEL"),
    trainingChannel: channel(env, "HANNES_TRAINING_CHANNEL"),
    apiKey: raw(env, "HANNES_API_KEY") || null,
    githubWebhookSecret: raw(env, "GITHUB_WEBHOOK_SECRET") || null,
    githubNotifyChannel: channel(env, "GITHUB_NOTIFY_CHANNEL"),
    githubBranch: raw(env, "HANNES_GITHUB_BRANCH") || "main",
    openrouterKey: raw(env, "OPENROUTER_API_KEY") || null,
    braveKey: raw(env, "BRAVE_SEARCH_KEY") || null,
    userToken: raw(env, "SLACK_USER_TOKEN") || null,
    deleteEmoji: raw(env, "HANNES_DELETE_EMOJI") || "x",
    dmDailyLimit: num(env, "HANNES_DM_DAILY_LIMIT", 1000, { min: 1 }),
    // Clamped, never throws: a bad hour must not stop the bot.
    compactHour: num(env, "HANNES_COMPACT_HOUR", 0, { min: 0, max: 23, clamp: true }),
    compactMinute: num(env, "HANNES_COMPACT_MINUTE", 5, { min: 0, max: 59, clamp: true }),
    // SPEC Q12: Pixl shipped Europe/Paris because its organisers were in France. LOADOUT is the
    // Ruhrgebiet ("51.4912° N 7.0452° E"), so the default moved to Berlin. Same UTC offset, so this
    // is about the label a deployment reports, not about when the digest fires.
    compactTz: raw(env, "HANNES_COMPACT_TZ") || "Europe/Berlin",
    logLevel,
    admins: adminIds(env),
  };
}

export interface SlackTokens {
  token: string;
  appToken: string;
}

/**
 * Socket Mode needs both tokens or Bolt starts and then fails per request,
 * so refuse to boot instead. Mirrors the ported Pixl check, renamed.
 */
export function requireSlackEnv(env: Env = process.env): SlackTokens {
  const token = raw(env, "SLACK_BOT_TOKEN");
  const appToken = raw(env, "SLACK_APP_TOKEN");
  const missing = [!token && "SLACK_BOT_TOKEN", !appToken && "SLACK_APP_TOKEN"].filter(Boolean);
  if (missing.length) throw new Error(`${BRAND.name} cannot start: missing ${missing.join(", ")}`);
  if (!appToken.startsWith("xapp-")) {
    throw new Error(
      `${BRAND.name} cannot start: SLACK_APP_TOKEN must be an app-level token (xapp-, scope connections:write)`,
    );
  }
  if (!token.startsWith("xoxb-")) {
    throw new Error(`${BRAND.name} cannot start: SLACK_BOT_TOKEN must be a bot token (xoxb-)`);
  }
  return { token, appToken };
}

/** Boot-time validation used by `bun run check:config` and by index.ts. */
export function validateEnv(env: Env = process.env): string[] {
  const problems: string[] = [];
  try {
    requireSlackEnv(env);
  } catch (e) {
    problems.push((e as Error).message);
  }
  if (!raw(env, "DATABASE_URL")) problems.push("DATABASE_URL must be set");
  try {
    adminIds(env);
  } catch (e) {
    problems.push((e as Error).message);
  }
  try {
    readEnv(env);
  } catch (e) {
    problems.push((e as Error).message);
  }
  return problems;
}
