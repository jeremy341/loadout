import { DEFAULT_LAPSE_API_BASE, LAPSE_API_BASE_ENV, LAPSE_API_TIMEOUT_MS } from "../lapse-constants";

export type LapseTimelapse = {
  id: string;
  name: string;
  duration: number;
  playbackUrl: string | null;
  thumbnailUrl: string | null;
};

export type LapseApiDeps = {
  fetch?: typeof fetch;
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
};

const API_PATH = "/api/hackatime/timelapsesForProject";
const USER_ID_PATTERN = /^\d{1,20}$/;
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const URL_CONTROL_OR_SPACE = /[\u0000-\u0020\u007f-\u009f\\]/;

function isDomainName(host: string): boolean {
  const labels = host.toLowerCase().replace(/\.$/, "").split(".");
  return /[a-z]/i.test(host) && labels.length > 1 && labels.every((label) => label.length > 0 && label.length <= 63 && HOST_LABEL.test(label));
}

export function isNumericLapseHackatimeUserId(value: unknown): value is string {
  return typeof value === "string" && USER_ID_PATTERN.test(value) && !/^0+$/.test(value);
}

function apiBase(env: Record<string, string | undefined>): string | null {
  const raw = env[LAPSE_API_BASE_ENV]?.trim() || DEFAULT_LAPSE_API_BASE;
  try {
    const url = new URL(raw);
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    if (
      url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
      !isDomainName(hostname) || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")
    ) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function safeMediaUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048 || URL_CONTROL_OR_SPACE.test(value)) return null;
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    if (
      url.protocol !== "https:" || !url.hostname || url.username || url.password || !isDomainName(hostname) ||
      hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")
    ) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function parseTimelapses(body: unknown): LapseTimelapse[] | null {
  const root = asRecord(body);
  const data = asRecord(root?.data);
  if (root?.ok !== true || !Array.isArray(data?.timelapses)) return null;

  return data.timelapses.flatMap((item): LapseTimelapse[] => {
    const lapse = asRecord(item);
    const id = lapse?.id === undefined || lapse?.id === null ? "" : String(lapse.id).trim();
    if (!id || id.length > 200) return [];
    const rawDuration = typeof lapse?.duration === "number" || typeof lapse?.duration === "string" ? Number(lapse.duration) : 0;
    return [{
      id,
      name: typeof lapse?.name === "string" && lapse.name.trim() ? lapse.name.trim().slice(0, 200) : "Untitled lapse",
      duration: Number.isFinite(rawDuration) && rawDuration >= 0 ? rawDuration : 0,
      playbackUrl: safeMediaUrl(lapse?.playbackUrl),
      thumbnailUrl: safeMediaUrl(lapse?.thumbnailUrl),
    }];
  });
}

function logFailure(code: string): void {
  console.error("Lapse recording lookup failed", code);
}

// Returns null when the lookup could not be completed, so callers can tell "unknown" from "none".
export async function lookupLapsesForHackatimeProject(
  hackatimeUserId: string,
  projectKey: string,
  deps: LapseApiDeps = {},
): Promise<LapseTimelapse[] | null> {
  const key = projectKey.trim();
  if (!isNumericLapseHackatimeUserId(hackatimeUserId) || !key || key.length > 200 || /[\u0000-\u001f\u007f]/.test(key)) return null;

  const base = apiBase(deps.env ?? process.env);
  if (!base) {
    logFailure("invalid-base");
    return null;
  }

  const url = new URL(API_PATH, base);
  url.searchParams.set("hackatimeUserId", hackatimeUserId);
  url.searchParams.set("projectKey", key);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? LAPSE_API_TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await (deps.fetch ?? fetch)(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        redirect: "error",
        cache: "no-store",
      });
    } catch {
      logFailure(controller.signal.aborted ? "timeout" : "network");
      return null;
    }
    if (!response.ok) {
      logFailure(`http-${response.status}`);
      return null;
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      logFailure(controller.signal.aborted ? "timeout" : "bad-response");
      return null;
    }
    const lapses = parseTimelapses(body);
    if (!lapses) {
      logFailure("bad-response");
      return null;
    }
    return lapses;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLapsesForHackatimeProject(
  hackatimeUserId: string,
  projectKey: string,
  deps: LapseApiDeps = {},
): Promise<LapseTimelapse[]> {
  return (await lookupLapsesForHackatimeProject(hackatimeUserId, projectKey, deps)) ?? [];
}
