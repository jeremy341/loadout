// The HTTP side of the real SiteClient. API: createTransport(options) -> { call, lookup, list, field }.
// Every call sends x-loadout-service-key, has a timeout that covers reading the body, and sends JSON.
// A GET is retried once on a network error, a timeout or a 5xx, and so are the read-only qa and similar-ticket lookups and the
// memory read (POSTs, so the question text or the reason is never in a URL that a proxy or host could log). Writes are never retried.
import { SiteError } from "../types";

export type TransportOptions = {
  baseUrl: string;
  serviceKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
};

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Query = Record<string, string | undefined>;
type Sent = { status: number; text: string };
type Outgoing = { method: Method; url: string; body: unknown };
type Settings = { root: string; serviceKey: string; doFetch: typeof fetch; timeoutMs: number; retryDelayMs: number };

export type Transport = {
  // Runs a request and returns the parsed body. 404 throws unless the caller asks for a lookup (see lookup).
  // safeToRetry marks a POST that is a read (the memory read), retried like a GET.
  call<T>(method: Method, path: string, opts?: { query?: Query; body?: unknown; safeToRetry?: boolean }): Promise<T>;
  // The site wraps every answer in one named field ({ ticket }, { ship }, { qa }); `key` names it. A 404 or null field is
  // "not found". With a readBody the lookup is a retried POST.
  lookup<T>(path: string, query: Query | undefined, key: string, readBody?: unknown): Promise<T | null>;
  // Lists must be arrays. A non-array reply is a contract break, so it fails loudly instead of looking empty.
  list<T>(path: string, key: string, query?: Query, options?: { safeToRetry?: boolean }): Promise<T[]>;
  // Pulls one named field out of an answer, failing loudly when it is missing.
  field<T>(value: unknown, key: string): T;
};

const SHORT_CODE = /^[a-z_]{2,40}$/;
const STATUS_CODES: Record<number, string> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  422: "invalid",
  429: "rate_limited",
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// One HTTP exchange with the timeout. Network failures and timeouts become SiteError codes.
async function attemptOnce({ doFetch, serviceKey, timeoutMs }: Settings, { method, url, body }: Outgoing): Promise<Sent> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { "x-loadout-service-key": serviceKey, accept: "application/json" };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await doFetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    return { status: res.status, text: await res.text() };
  } catch {
    throw new SiteError(controller.signal.aborted ? "timeout" : "network", 0);
  } finally {
    clearTimeout(timer);
  }
}

// Applies the retry. Returns the last response even when it is a 5xx, so the caller maps it.
async function send(settings: Settings, request: Outgoing, safeToRetry = request.method === "GET"): Promise<Sent> {
  if (!safeToRetry) return attemptOnce(settings, request);

  try {
    const sent = await attemptOnce(settings, request);
    if (!isServerError(sent)) return sent;
  } catch (err) {
    if (!(err instanceof SiteError)) throw err;
  }
  await sleep(settings.retryDelayMs);
  return attemptOnce(settings, request);
}

function isServerError(sent: Sent): boolean {
  return sent.status >= 500;
}

function errorCode(status: number, text: string): string {
  try {
    const body = JSON.parse(text) as { error?: unknown };
    if (typeof body.error === "string" && SHORT_CODE.test(body.error)) return body.error;
  } catch {
    // Not JSON: fall through to the status mapping.
  }
  return STATUS_CODES[status] ?? (status >= 500 ? "server_error" : `http_${status}`);
}

function checkStatus(sent: Sent): void {
  if (sent.status >= 400) throw new SiteError(errorCode(sent.status, sent.text), sent.status);
}

// The site contract in types.ts defines the shape; this is the single cast at the boundary.
function parseBody<T>(sent: Sent): T {
  try {
    return JSON.parse(sent.text) as T;
  } catch {
    throw new SiteError("bad_response", sent.status);
  }
}

function buildUrl(root: string, path: string, query?: Query): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) search.set(key, value);
  }
  const qs = search.toString();
  return `${root}${path}${qs ? `?${qs}` : ""}`;
}

async function call<T>(settings: Settings, method: Method, path: string, opts: { query?: Query; body?: unknown; safeToRetry?: boolean } = {}): Promise<T> {
  const sent = await send(settings, { method, url: buildUrl(settings.root, path, opts.query), body: opts.body }, opts.safeToRetry ?? method === "GET");
  checkStatus(sent);
  if (sent.text.trim() === "") return undefined as T;
  return parseBody<T>(sent);
}

async function lookup<T>(settings: Settings, url: string, key: string, readBody: unknown): Promise<T | null> {
  const sent = readBody === undefined
    ? await send(settings, { method: "GET", url, body: undefined })
    : await send(settings, { method: "POST", url, body: readBody }, true);
  if (sent.status === 404) return null;
  checkStatus(sent);
  if (sent.text.trim() === "") return null;
  const value = parseBody<Record<string, unknown> | null>(sent)?.[key];
  return (value ?? null) as T | null;
}

function field<T>(value: unknown, key: string): T {
  const inner = (value as Record<string, unknown> | null | undefined)?.[key];
  if (inner === undefined) throw new SiteError("bad_response", 200);
  return inner as T;
}

export function createTransport(options: TransportOptions): Transport {
  const settings: Settings = {
    root: `${options.baseUrl.replace(/\/+$/, "")}/api/internal/bot/`,
    serviceKey: options.serviceKey,
    doFetch: options.fetch ?? fetch,
    timeoutMs: options.timeoutMs ?? 8000,
    retryDelayMs: options.retryDelayMs ?? 300,
  };
  return {
    call: (method, path, opts) => call(settings, method, path, opts),
    lookup: (path, query, key, readBody) => lookup(settings, buildUrl(settings.root, path, query), key, readBody),
    list: async <T>(path: string, key: string, query?: Query, callOptions?: { safeToRetry?: boolean }) => {
      const value = field<unknown>(await call<unknown>(settings, "GET", path, { query, safeToRetry: callOptions?.safeToRetry }), key);
      if (!Array.isArray(value)) throw new SiteError("bad_response", 200);
      return value as T[];
    },
    field,
  };
}
