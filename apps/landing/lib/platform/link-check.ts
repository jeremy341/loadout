// Are a project's source and demo addresses real? Ship-time checks, server only (Pixl routes/urlLiveness.ts and
// routes/gitRepoUrl.ts, adopted). Builders choose these addresses, so every request is guarded against SSRF:
//   - public https only, checked again with checkLinkUrl's host rules on every redirect hop
//   - the name is resolved and every address it has must be public, and the connection resolves with the same guarded lookup,
//     so a name cannot change its answer between the check and the connect
//   - redirects are followed by hand with a hop limit, each request and the whole check time out, and bodies are capped
// fetch is not used because it cannot pin the address it connects to.
//
// Verdicts: "ok"; "dead" (the address does not work); "blocked" (not a public https address); "unknown" (our network or a
// rate limit got in the way, so nothing was learned and the builder must not be blamed). A repository can also be "not-git".
//
// API:
//   checkLiveLink(url, deps?)                      -> { verdict, reason }
//   checkGitRepo(url, deps?)                       -> { verdict, reason }
//   checkShipLinks({ repoUrl, demoUrl }, deps?)    -> { repo, demo }, null for an address that is empty
import type { LookupAddress } from "node:dns";
import { lookup as dnsLookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import https from "node:https";
import { isIP } from "node:net";

import { checkLinkUrl } from "./profile";

export type LinkVerdict = "ok" | "dead" | "blocked" | "unknown";
export type RepoVerdict = LinkVerdict | "not-git";
export type LinkCheck = { verdict: LinkVerdict; reason: string };
export type RepoCheck = { verdict: RepoVerdict; reason: string };

export type Lookup = (hostname: string) => Promise<LookupAddress[]>;
export type PinnedLookup = (
  hostname: string,
  options: { all?: boolean },
  callback: (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
) => void;
export type TransportRequest = {
  method: "HEAD" | "GET";
  headers: Record<string, string>;
  lookup: PinnedLookup;
  timeoutMs: number;
  // Bytes of the body to read. 0 drops it.
  maxBodyBytes: number;
};
export type TransportResponse = {
  status: number;
  location: string | null;
  contentType: string | null;
  body: string;
  setCookies: string[];
};
export type Transport = (url: URL, request: TransportRequest) => Promise<TransportResponse>;

export type LinkCheckDeps = {
  lookup?: Lookup;
  transport?: Transport;
  // One request. Default 8 seconds.
  timeoutMs?: number;
  // All hops and retries of one check. Default 15 seconds.
  totalTimeoutMs?: number;
  // A host that is always up. When an address fails, this tells our outage from a dead link.
  canaryUrl?: string;
};

const MAX_HOPS = 8;
const MAX_URL_LENGTH = 4000;
const BODY_BYTES = 256;
const CANARY_URL = "https://github.com/";
const USER_AGENT = "loadout-link-check";
const BLOCKED_CODE = "EBLOCKEDHOST";

// Errors that are about our own machine or resolver, whatever the address is.
const LOCAL_ERROR_CODES = new Set(["EAI_AGAIN", "ENETUNREACH", "ENETDOWN", "EADDRNOTAVAIL", "EMFILE", "ENFILE", "ENOBUFS", "ENOMEM", "ESERVFAIL", "EREFUSED"]);

// These answer a bot's request with an error even when the page works, so a public address is enough (Pixl).
const UNFETCHABLE_HOSTS = new Set(["roblox.com", "share.streamlit.io"]);

const KNOWN_FORGE_HOSTS = new Set(["github.com", "gitlab.com", "codeberg.org", "bitbucket.org", "gitea.com", "git.sr.ht"]);

// ---- Addresses ----

function ipv6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase().split("%")[0];
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) {
    if (isIP(v4[1]) !== 4) return null;
    const [a, b, c, d] = v4[1].split(".").map(Number);
    s = `${s.slice(0, -v4[1].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array<string>(fill).fill("0"), ...tail].map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return groups.length === 8 && groups.every((g) => !Number.isNaN(g)) ? groups : null;
}

const v4FromGroups = (hi: number, lo: number): string => [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff].join(".");

// True for anything that is not an ordinary public unicast address. Unreadable input is refused.
export function isBlockedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) {
    const [a, b, c] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || // this network, private, loopback
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT, some clouds' metadata
      (a === 169 && b === 254) || // link-local, cloud metadata
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || // private
      (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) || // protocol and documentation
      (a === 198 && (b === 18 || b === 19)) || // benchmarking
      a >= 224 || // multicast, reserved, broadcast
      ip === "168.63.129.16" // Azure's host service
    );
  }
  if (version !== 6) return true;
  const g = ipv6Groups(ip);
  if (!g) return true;
  const zero = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  // IPv4-mapped and NAT64 carry an IPv4 address: judge that one.
  if ((zero(0, 5) && g[5] === 0xffff) || (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6))) return isBlockedIp(v4FromGroups(g[6], g[7]));
  // Only global unicast (2000::/3) is left. That refuses ::, ::1, fc00::/7, fe80::/10, multicast and the rest.
  if ((g[0] & 0xe000) !== 0x2000) return true;
  if (g[0] === 0x2002) return true; // 6to4
  if (g[0] === 0x2001 && (g[1] === 0 || g[1] === 0x0db8)) return true; // Teredo, documentation
  return false;
}

// The address as a URL when it is public https, else null. Host rules are profile.ts's, without its short length cap, because
// sign-in redirects are long.
export function publicHttpsUrl(raw: string): URL | null {
  if (raw.length > MAX_URL_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  return checkLinkUrl(`https://${url.host}`).ok ? url : null;
}

const coded = (code: string, message: string) => Object.assign(new Error(message), { code });

const defaultLookup: Lookup = (hostname) => dnsLookup(hostname, { all: true });

async function resolvePublic(hostname: string, lookup: Lookup, timeoutMs: number): Promise<LookupAddress[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const addresses = await Promise.race([
      lookup(hostname),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(coded("ETIMEDOUT", "name lookup timed out")), timeoutMs);
      }),
    ]);
    if (addresses.length === 0) throw coded("ENOTFOUND", "no address");
    if (addresses.some((a) => isBlockedIp(a.address))) throw coded(BLOCKED_CODE, "not a public address");
    return addresses;
  } finally {
    clearTimeout(timer);
  }
}

// The lookup the connection itself uses.
export function pinnedLookup(lookup: Lookup, timeoutMs: number): PinnedLookup {
  return (hostname, options, callback) => {
    resolvePublic(hostname, lookup, timeoutMs).then(
      (addresses) => {
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      },
      (error: NodeJS.ErrnoException) => callback(error, ""),
    );
  };
}

// ---- One request ----

function readCapped(response: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const finish = () => {
      response.destroy();
      resolve(Buffer.concat(chunks).subarray(0, maxBytes).toString("utf8"));
    };
    response.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= maxBytes) finish();
    });
    response.once("end", finish);
    response.once("error", finish);
    response.once("close", finish);
  });
}

export const nodeTransport: Transport = (url, request) =>
  new Promise((resolve, reject) => {
    const outgoing = https.request(
      url,
      {
        method: request.method,
        headers: request.headers,
        lookup: request.lookup,
        signal: AbortSignal.timeout(request.timeoutMs),
        agent: false, // no pooled connection to another address
      },
      (response) => {
        const head = {
          status: response.statusCode ?? 0,
          location: response.headers.location ?? null,
          contentType: response.headers["content-type"] ?? null,
          setCookies: response.headers["set-cookie"] ?? [],
        };
        if (request.maxBodyBytes <= 0) {
          response.destroy();
          resolve({ ...head, body: "" });
          return;
        }
        readCapped(response, request.maxBodyBytes).then((body) => resolve({ ...head, body }));
      },
    );
    outgoing.on("error", reject);
    outgoing.end();
  });

// ---- Following an address ----

type Resolved = Required<LinkCheckDeps>;

function withDefaults(deps: LinkCheckDeps): Resolved {
  return {
    lookup: deps.lookup ?? defaultLookup,
    transport: deps.transport ?? nodeTransport,
    timeoutMs: deps.timeoutMs ?? 8000,
    totalTimeoutMs: deps.totalTimeoutMs ?? 15000,
    canaryUrl: deps.canaryUrl ?? CANARY_URL,
  };
}

const errorCode = (error: unknown): string => String((error as NodeJS.ErrnoException | null)?.code ?? "");

async function canaryReachable(deps: Resolved): Promise<boolean> {
  const url = new URL(deps.canaryUrl);
  const timeoutMs = Math.min(deps.timeoutMs, 4000);
  try {
    await resolvePublic(url.hostname, deps.lookup, timeoutMs);
    await deps.transport(url, { method: "HEAD", headers: { "User-Agent": USER_AGENT }, lookup: pinnedLookup(deps.lookup, timeoutMs), timeoutMs, maxBodyBytes: 0 });
    return true;
  } catch {
    return false;
  }
}

async function failure(error: unknown, deps: Resolved): Promise<LinkCheck> {
  const code = errorCode(error);
  if (code === BLOCKED_CODE) return { verdict: "blocked", reason: "not a public address" };
  if (LOCAL_ERROR_CODES.has(code) || !(await canaryReachable(deps))) return { verdict: "unknown", reason: "our network could not check it" };
  return { verdict: "dead", reason: code === "ENOTFOUND" ? "the host name does not exist" : "the host did not answer" };
}

// Cookies set along the way are replayed to the same host only: some hosts bounce through a sign-in that loops without them.
type CookieJar = Map<string, Map<string, string>>;

function storeCookies(jar: CookieJar, host: string, setCookies: string[]): void {
  for (const raw of setCookies.slice(0, 20)) {
    const pair = raw.split(";", 1)[0];
    const equals = pair.indexOf("=");
    if (equals <= 0) continue;
    const name = pair.slice(0, equals).trim();
    const value = pair.slice(equals + 1).trim();
    const cookies = jar.get(host) ?? new Map<string, string>();
    if (!value || /;\s*max-age=0\b/i.test(raw)) cookies.delete(name);
    else cookies.set(name, value);
    jar.set(host, cookies);
  }
}

type Followed = { response: TransportResponse } | { check: LinkCheck };

async function follow(start: string, method: "HEAD" | "GET", headers: Record<string, string>, maxBodyBytes: number, deps: Resolved): Promise<Followed> {
  const deadline = Date.now() + deps.totalTimeoutMs;
  const jar: CookieJar = new Map();
  let current = start;

  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const url = publicHttpsUrl(current);
    if (!url) return { check: { verdict: "blocked", reason: "not a public https address" } };

    const send = async (verb: "HEAD" | "GET"): Promise<TransportResponse> => {
      const timeoutMs = Math.min(deps.timeoutMs, deadline - Date.now());
      if (timeoutMs <= 0) throw coded("ETIMEDOUT", "the check took too long");
      await resolvePublic(url.hostname, deps.lookup, timeoutMs);
      const cookies = jar.get(url.host);
      const cookie: Record<string, string> = cookies && cookies.size > 0 ? { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") } : {};
      return deps.transport(url, { method: verb, headers: { ...headers, ...cookie }, lookup: pinnedLookup(deps.lookup, timeoutMs), timeoutMs, maxBodyBytes });
    };
    // One retry for a passing failure. A refused address is a verdict, not a blip.
    const sendTwice = (verb: "HEAD" | "GET") => send(verb).catch((error: unknown) => {
      if (errorCode(error) === BLOCKED_CODE) throw error;
      return send(verb);
    });

    let response: TransportResponse;
    try {
      if (UNFETCHABLE_HOSTS.has(url.hostname.replace(/^www\./, ""))) {
        await resolvePublic(url.hostname, deps.lookup, deps.timeoutMs);
        return { response: { status: 200, location: null, contentType: null, body: "", setCookies: [] } };
      }
      response = await sendTwice(method);
      if (method === "HEAD" && (response.status === 405 || response.status === 501)) response = await sendTwice("GET");
    } catch (error) {
      return { check: await failure(error, deps) };
    }

    storeCookies(jar, url.host, response.setCookies);
    if (response.status < 300 || response.status >= 400) return { response };
    if (!response.location) return { check: { verdict: "dead", reason: "a redirect with no target" } };
    try {
      current = new URL(response.location, url).toString();
    } catch {
      return { check: { verdict: "dead", reason: "a redirect to an unreadable address" } };
    }
  }
  return { check: { verdict: "dead", reason: "too many redirects" } };
}

// ---- The checks ----

export async function checkLiveLink(url: string, deps: LinkCheckDeps = {}): Promise<LinkCheck> {
  const followed = await follow(url, "HEAD", { "User-Agent": USER_AGENT }, 0, withDefaults(deps));
  if ("check" in followed) return followed.check;
  const { status } = followed.response;
  // 401 and 403 mean something is there and wants a sign-in.
  if ((status >= 200 && status < 300) || status === 401 || status === 403) return { verdict: "ok", reason: "it answered" };
  if (status === 408 || status === 429) return { verdict: "unknown", reason: `the host asked us to try later (${status})` };
  // A fault on the host's side passes, so it never counts against the builder.
  if (status >= 500) return { verdict: "unknown", reason: `the host could not answer (${status})` };
  return { verdict: "dead", reason: `the host answered ${status}` };
}

// Smart HTTP answers with a pkt-line advertisement; dumb HTTP serves "<sha>\t<ref>" lines.
export function looksLikeGitAdvertisement(contentType: string, body: string): boolean {
  if (contentType.toLowerCase().includes("application/x-git-upload-pack-advertisement")) return true;
  return /^[0-9a-f]{4}# service=git-upload-pack/.test(body) || /^[0-9a-f]{40}\s+\S+/.test(body);
}

// The known forges pass on their address shape alone (checkLiveLink says whether the repository exists). Any other host is
// asked for Git's discovery page, the first request `git clone` makes, so no list of hosts is needed.
export async function checkGitRepo(url: string, deps: LinkCheckDeps = {}): Promise<RepoCheck> {
  const repo = publicHttpsUrl(url);
  if (!repo) return { verdict: "blocked", reason: "not a public https address" };
  const segments = repo.pathname.split("/").filter(Boolean).length;
  if (KNOWN_FORGE_HOSTS.has(repo.hostname.replace(/^www\./, ""))) {
    return segments >= 2 ? { verdict: "ok", reason: "a repository address" } : { verdict: "not-git", reason: "not a repository address" };
  }
  if (segments < 1) return { verdict: "not-git", reason: "not a repository address" };

  repo.hash = "";
  repo.pathname = `${repo.pathname.replace(/\/+$/, "")}/info/refs`;
  repo.search = "?service=git-upload-pack";
  // Some hosts only serve the advertisement to something that looks like git.
  const followed = await follow(repo.toString(), "GET", { "User-Agent": "git/2.43.0 (loadout-link-check)" }, BODY_BYTES, withDefaults(deps));
  if ("check" in followed) return followed.check;
  const { status, contentType, body } = followed.response;
  if (status === 408 || status === 429 || status >= 500) return { verdict: "unknown", reason: `the host could not answer (${status})` };
  if (status >= 200 && status < 300 && looksLikeGitAdvertisement(contentType ?? "", body)) return { verdict: "ok", reason: "it serves Git" };
  return { verdict: "not-git", reason: "it does not serve Git" };
}

export async function checkShipLinks(
  links: { repoUrl: string | null | undefined; demoUrl: string | null | undefined },
  deps: LinkCheckDeps = {},
): Promise<{ repo: RepoCheck | null; demo: LinkCheck | null }> {
  const repoUrl = links.repoUrl?.trim();
  const demoUrl = links.demoUrl?.trim();
  const checkRepo = async (url: string): Promise<RepoCheck> => {
    const git = await checkGitRepo(url, deps);
    return git.verdict === "ok" ? checkLiveLink(url, deps) : git;
  };
  const [repo, demo] = await Promise.all([
    repoUrl ? checkRepo(repoUrl) : null,
    demoUrl ? checkLiveLink(demoUrl, deps) : null,
  ]);
  return { repo, demo };
}
