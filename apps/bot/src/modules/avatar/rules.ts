// The pixel-art avatar command, pure rules: the request, a picture's format and size read from its header (before any pixel is
// decoded), the avatar host check, and the pixelating itself. Nothing here touches the network or Slack, so it is tested alone.
// API: parseAvatarRequest(text) -> { ok, value: { size, target? } } or { ok: false, reason: "usage" | "size" };
//      pictureFormat(bytes) -> "png" | "jpeg" | null; pictureSize(bytes) -> { width, height } | null;
//      withinPictureLimits(size) -> boolean; boundedPng(bytes) -> boolean (safe to hand to the PNG decoder); avatarUrl(raw) -> URL | null (https, and an exact Slack avatar host only);
//      pixelate(picture, size) -> Picture. A picture is { width, height, data } with RGBA bytes, four per pixel.
import { parseMentionId } from "../commands/rules";

export { PICTURE_MAX_SIDE, boundedPng, pictureFormat, pictureSize, withinPictureLimits } from "./picture-header";
export type { PictureSize } from "./picture-header";

export const PIXEL_SIZE_MIN = 2;
export const PIXEL_SIZE_MAX = 64;
export const PIXEL_SIZE_DEFAULT = 8;
// The finished square is about this many pixels a side, so every size gives a picture of similar size on screen.
const OUTPUT_SIDE = 512;
// Slack's own avatar hosts. Anything else, including a redirect to another host, is refused.
const AVATAR_HOSTS: readonly string[] = ["avatars.slack-edge.com", "ca.slack-edge.com"];

// target is the member whose picture is used when the requester names someone; without it, the requester's own.
// Slack's own bot account, which users.info does not mark as a bot.
const SLACKBOT = "USLACKBOT";

export type PixelRequest = { size: number; target?: string };
export type PixelParse = { ok: true; value: PixelRequest } | { ok: false; reason: "usage" | "size" };
export type Picture = { width: number; height: number; data: Uint8Array };

// "[@member] [size]": an optional Slack mention of a member, then an optional whole-number size. A typed "@name" that Slack did not
// turn into a mention cannot be looked up, so it is a usage error, as are more than two words.
export function parseAvatarRequest(text: string): PixelParse {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length > 2) return { ok: false, reason: "usage" };
  const target = words[0] !== undefined && namesSomeone(words[0]) ? parseMentionId(words[0]) : null;
  if (words[0] !== undefined && namesSomeone(words[0]) && (target === null || target === SLACKBOT)) return { ok: false, reason: "usage" };
  const rest = target === null ? words : words.slice(1);
  if (rest.length > 1 || rest.some(namesSomeone)) return { ok: false, reason: "usage" };
  const size = rest[0] === undefined ? PIXEL_SIZE_DEFAULT : parsePixelSize(rest[0]);
  if (size === null) return { ok: false, reason: "size" };
  return { ok: true, value: target === null ? { size } : { size, target } };
}

function namesSomeone(word: string): boolean {
  if (word.startsWith("<") || word.startsWith("@")) return true;
  return parseMentionId(word) !== null;
}

function parsePixelSize(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const size = Number(raw);
  if (!Number.isInteger(size)) return null;
  return size >= PIXEL_SIZE_MIN && size <= PIXEL_SIZE_MAX ? size : null;
}


// The URL when it is https, names no user or password, uses the default port and is one of Slack's avatar hosts; otherwise null.
export function avatarUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const credentialed = url.username !== "" || url.password !== "";
  const plain = url.protocol === "https:" && url.port === "" && !credentialed;
  return plain && AVATAR_HOSTS.includes(url.hostname) ? url : null;
}

// Each size x size cell takes the colour of the source pixel at its centre (nearest neighbour). Each cell is then drawn as a solid
// block, block = floor(OUTPUT_SIDE / size) output pixels a side, so the result is size * block pixels square and nothing is blended.
export function pixelate(picture: Picture, size: number): Picture {
  const cells = sampleCells(picture, size);
  const block = Math.floor(OUTPUT_SIDE / size);
  const side = size * block;
  const data = new Uint8Array(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const from = (Math.floor(y / block) * size + Math.floor(x / block)) * 4;
      data.set(cells.subarray(from, from + 4), (y * side + x) * 4);
    }
  }
  return { width: side, height: side, data };
}

function sampleCells(picture: Picture, size: number): Uint8Array {
  const cells = new Uint8Array(size * size * 4);
  for (let cy = 0; cy < size; cy++) {
    for (let cx = 0; cx < size; cx++) {
      const sx = Math.min(picture.width - 1, Math.floor(((cx + 0.5) * picture.width) / size));
      const sy = Math.min(picture.height - 1, Math.floor(((cy + 0.5) * picture.height) / size));
      const from = (sy * picture.width + sx) * 4;
      cells.set(picture.data.subarray(from, from + 4), (cy * size + cx) * 4);
    }
  }
  return cells;
}
