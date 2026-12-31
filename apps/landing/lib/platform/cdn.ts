// The Hack Club CDN for journal photos (https://cdn.hackclub.com/docs/api). Server only. With LOADOUT_HACKCLUB_CDN exactly "on"
// and LOADOUT_HACKCLUB_CDN_KEY set, a new journal photo is uploaded there and its row keeps the CDN address; otherwise the photo
// stays in the local store. The switch covers new uploads only: a photo already on the CDN is still read, and still deleted while
// the key is set. A CDN address is permanent and public: anyone who has the link can open the file. Callers re-encode the image
// first (processImage), so no location or camera data ever leaves the server.
//
//   cdnUploadsOn(env)            -> true when new journal photos go to the CDN
//   cdnKey(env)                  -> the key, or null when unset or under a test run
//   cdnUpload(bytes, name, type) -> the file's https://cdn.hackclub.com/<id>/<name> address
//   cdnRead(url)                 -> Buffer | null
//   cdnRemove(url)               -> deletes the file for good, ignores one already gone
import { cdnFileId } from "./media-url";

const API = "https://cdn.hackclub.com/api/v4";
const TIMEOUT_MS = 20_000;

export class CdnError extends Error {}

// Bun loads .env.local for `bun test`, so a test run must never reach the real account.
export function cdnKey(env: Record<string, string | undefined> = process.env): string | null {
  if (env.NODE_ENV === "test") return null;
  return env.LOADOUT_HACKCLUB_CDN_KEY?.trim() || null;
}

export function cdnUploadsOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.LOADOUT_HACKCLUB_CDN === "on" && cdnKey(env) !== null;
}

type Options = { key?: string | null; request?: typeof fetch };

function need(options: Options): { key: string; request: typeof fetch } {
  const key = options.key === undefined ? cdnKey() : options.key;
  if (!key) throw new CdnError("The photo host is not set up on this server.");
  return { key, request: options.request ?? fetch };
}

export async function cdnUpload(bytes: Buffer, name: string, type: string, options: Options = {}): Promise<string> {
  const { key, request } = need(options);
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)], { type }), name);
  const response = await request(`${API}/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new CdnError(`The photo host refused the upload (${response.status}).`);
  const url = ((await response.json()) as { url?: unknown }).url;
  if (typeof url !== "string" || !cdnFileId(url)) throw new CdnError("The photo host gave back an unexpected address.");
  return url;
}

export async function cdnRead(url: string, options: Pick<Options, "request"> = {}): Promise<Buffer | null> {
  if (!cdnFileId(url)) return null;
  try {
    const response = await (options.request ?? fetch)(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export async function cdnRemove(url: string, options: Options = {}): Promise<void> {
  const id = cdnFileId(url);
  if (!id) return;
  const { key, request } = need(options);
  const response = await request(`${API}/upload/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok && response.status !== 404) throw new CdnError(`The photo host did not delete a file (${response.status}).`);
}
