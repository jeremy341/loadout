import { describe, expect, test } from "bun:test";
import { PLACEHOLDER_ADAPTERS, PLACEHOLDER_IDS, placeholderStatuses } from "./placeholders";
import { airtableSettings } from "./service-settings";
import { PROVISIONAL_LABEL, formatProvisional, isFinal, provisional } from "./provisional";
import { fraudyStatus } from "./fraudy-status";
import { signWebhook, verifyWebhook, WEBHOOK_TOLERANCE_SECONDS } from "./webhook-signature";
import { checkImageSafety, sniffImageKind } from "./image-safety";

const SECRET = "0123456789abcdef-secret";
const NOW = new Date("2026-11-22T12:00:00Z");
const ts = String(Math.floor(NOW.getTime() / 1000));
const body = '{"event":"outcome.set"}';

const FILLED = {
  LOADOUT_AIRTABLE_TOKEN: "patSecretTokenValue",
  LOADOUT_AIRTABLE_BASE_ID: "appAAAAAAAAAAAAAA",
  LOADOUT_AIRTABLE_TABLE_ID: "tblBBBBBBBBBBBBBB",
  LOADOUT_AIRBRIDGE_URL: "https://airbridge.example/secret-path",
  LOADOUT_HCB_ORG: "secret-org",
  LOADOUT_YSWS_ARCHIVE_URL: "https://ships.example/secret-list",
};

describe("placeholder adapters", () => {
  test("every placeholder answers not connected with no live data, filled in or not", async () => {
    for (const env of [{}, FILLED, { ...FILLED, LOADOUT_AIRTABLE_SYNC: "on" }]) {
      for (const id of PLACEHOLDER_IDS) {
        const result = await PLACEHOLDER_ADAPTERS[id].read(env);
        expect(result.ok).toBe(false);
        expect(result.live).toBe(false);
      }
    }
  });
  test("an empty environment names what is missing, in a fixed order", async () => {
    const lines = await placeholderStatuses({});
    expect(lines.map((l) => [l.id, l.state, l.missing])).toEqual([
      ["airtable", "not_configured", ["LOADOUT_AIRTABLE_UNIFIED_TOKEN", "LOADOUT_AIRTABLE_BASE_ID", "LOADOUT_AIRTABLE_TABLE_ID"]],
      ["unified-database", "no_settings", []],
      ["ships", "not_configured", ["LOADOUT_YSWS_ARCHIVE_URL"]],
      ["airbridge", "not_configured", ["LOADOUT_AIRBRIDGE_URL", "LOADOUT_AIRTABLE_UNIFIED_TOKEN", "LOADOUT_AIRTABLE_BASE_ID", "LOADOUT_AIRTABLE_TABLE_ID"]],
      ["hcb", "not_configured", ["LOADOUT_HCB_ORG"]],
    ]);
    expect(lines.filter((l) => l.id !== "ships").every((l) => l.message.includes("not connected"))).toBe(true);
  });
  test("filled-in settings are reported as not connected, never as live, and no value is shown", async () => {
    for (const sync of [undefined, "on"]) {
      const lines = await placeholderStatuses({ ...FILLED, LOADOUT_AIRTABLE_SYNC: sync });
      expect(lines.map((l) => l.state)).toEqual(["configured_unverified", "no_settings", "configured_unverified", "configured_unverified", "configured_unverified"]);
      expect(lines.every((l) => l.missing.length === 0)).toBe(true);
      const shown = JSON.stringify(lines);
      for (const value of Object.values(FILLED)) expect(shown).not.toContain(value);
    }
  });
});

describe("environment reference", () => {
  test("lists every setting these services need, empty, so the switch starts off", async () => {
    const example = await Bun.file(new URL("../../../.env.example", import.meta.url)).text();
    const needed = (await placeholderStatuses({})).flatMap((line) => line.missing);
    for (const name of [...needed, "LOADOUT_AIRTABLE_SYNC"]) expect(example).toMatch(new RegExp(`^${name}=\\r?$`, "m"));
  });
});

describe("Airtable settings", () => {
  test("the switch is off unless it is exactly on", () => {
    for (const value of [undefined, "", "true", "1", "ON", "off"]) expect(airtableSettings({ LOADOUT_AIRTABLE_SYNC: value }).syncOn).toBe(false);
    expect(airtableSettings({ LOADOUT_AIRTABLE_SYNC: "on" }).syncOn).toBe(true);
  });
  test("a connection needs all three settings in Airtable's shape", () => {
    expect(airtableSettings(FILLED).connection).toEqual({ token: "patSecretTokenValue", baseId: "appAAAAAAAAAAAAAA", tableId: "tblBBBBBBBBBBBBBB" });
    for (const bad of ["", "app123", "appAAAAAAAAAAAAAA/../x", "tblAAAAAAAAAAAAAA"]) {
      const settings = airtableSettings({ ...FILLED, LOADOUT_AIRTABLE_BASE_ID: bad });
      expect(settings.connection).toBeNull();
      expect(settings.missing).toEqual(["LOADOUT_AIRTABLE_BASE_ID"]);
    }
  });
});

describe("provisional values", () => {
  test("a working value is labelled and never final", () => {
    const price = provisional("price", 5, "owner working value");
    expect(price.provisional).toBe(true);
    expect(price.label).toBe(PROVISIONAL_LABEL);
    expect(isFinal(price)).toBe(false);
    expect(formatProvisional({ ...price, value: "5.00" })).toBe("5.00 (Provisional, not confirmed: owner working value)");
  });
  test("only an explicit provisional:false counts as final", () => {
    expect(isFinal({ provisional: false })).toBe(true);
    expect(isFinal({})).toBe(false);
    expect(isFinal(null)).toBe(false);
  });
  test("a blank source falls back to unspecified", () => {
    expect(provisional("dates", "2027-01-01", "  ").source).toBe("unspecified");
  });
});

describe("webhook signature", () => {
  test("a correctly signed, fresh request verifies", () => {
    const signature = signWebhook(SECRET, ts, body);
    expect(verifyWebhook({ secret: SECRET, timestamp: ts, signature, rawBody: body, now: NOW })).toEqual({ ok: true });
  });
  test("a changed body fails", () => {
    const signature = signWebhook(SECRET, ts, body);
    expect(verifyWebhook({ secret: SECRET, timestamp: ts, signature, rawBody: body + " ", now: NOW })).toEqual({ ok: false, reason: "mismatch" });
  });
  test("a wrong secret fails", () => {
    const signature = signWebhook("another-secret-value-here", ts, body);
    expect(verifyWebhook({ secret: SECRET, timestamp: ts, signature, rawBody: body, now: NOW })).toEqual({ ok: false, reason: "mismatch" });
  });
  test("a replayed request outside the tolerance is refused", () => {
    const old = String(Math.floor(NOW.getTime() / 1000) - WEBHOOK_TOLERANCE_SECONDS - 1);
    const signature = signWebhook(SECRET, old, body);
    expect(verifyWebhook({ secret: SECRET, timestamp: old, signature, rawBody: body, now: NOW })).toEqual({ ok: false, reason: "stale" });
  });
  test("an unset or short secret means not configured, never accepted", () => {
    const signature = signWebhook("x", ts, body);
    expect(verifyWebhook({ secret: undefined, timestamp: ts, signature, rawBody: body, now: NOW })).toEqual({ ok: false, reason: "not_configured" });
    expect(verifyWebhook({ secret: "short", timestamp: ts, signature, rawBody: body, now: NOW })).toEqual({ ok: false, reason: "not_configured" });
  });
  test("missing or malformed headers are refused", () => {
    expect(verifyWebhook({ secret: SECRET, timestamp: null, signature: "sha256=00", rawBody: body, now: NOW })).toEqual({ ok: false, reason: "missing" });
    expect(verifyWebhook({ secret: SECRET, timestamp: "abc", signature: "sha256=" + "0".repeat(64), rawBody: body, now: NOW })).toEqual({ ok: false, reason: "malformed" });
  });
});

// Image safety tests build small containers byte by byte, so the scanner runs on real structure.
const u32be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u32le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const chunk = (type: string, data: number[]) => [...u32be(data.length), ...ascii(type), ...data, 0, 0, 0, 0];

function png(...chunks: number[][]) {
  return new Uint8Array([...PNG_SIG, ...chunk("IHDR", new Array(13).fill(0)), ...chunks.flat(), ...chunk("IEND", [])]);
}

// A JPEG whose APP1 Exif block has an IFD0 entry for the GPS pointer (tag 0x8825), big-endian TIFF.
function jpegWithGps(): Uint8Array {
  const tiff = [...ascii("MM"), 0, 0x2a, ...u32be(8), 0, 1, 0x88, 0x25, 0, 4, ...u32be(1), ...u32be(0), ...u32be(0)];
  const data = [...ascii("Exif\0\0"), ...tiff];
  const length = data.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 255, ...data, 0xff, 0xd9]);
}

describe("image safety", () => {
  test("magic bytes decide the type, not the name", () => {
    expect(sniffImageKind(png())).toBe("png");
    expect(sniffImageKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("jpeg");
    expect(sniffImageKind(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(sniffImageKind(new TextEncoder().encode("GIF89a........"))).toBeNull();
  });
  test("SVG, GIF and empty files are refused", () => {
    expect(checkImageSafety(new TextEncoder().encode("<svg></svg>"))).toEqual({ ok: false, reason: "unknown-type" });
    expect(checkImageSafety(new TextEncoder().encode("GIF89a........"))).toEqual({ ok: false, reason: "unknown-type" });
    expect(checkImageSafety(new Uint8Array())).toEqual({ ok: false, reason: "empty" });
  });
  test("a clean PNG reports no metadata", () => {
    expect(checkImageSafety(png())).toEqual({ ok: true, type: "png", metadata: [], action: "none" });
  });
  test("a PNG with an eXIf chunk and an XMP text chunk is flagged for stripping", () => {
    const xmp = ascii("XML:com.adobe.xmp\0\0\0\0\0");
    const result = checkImageSafety(png(chunk("eXIf", [1, 2, 3]), chunk("iTXt", xmp)));
    expect(result).toEqual({ ok: true, type: "png", metadata: ["exif", "xmp"], action: "strip-on-reencode" });
  });
  test("a JPEG with a GPS pointer reports exif and gps", () => {
    expect(checkImageSafety(jpegWithGps())).toEqual({ ok: true, type: "jpeg", metadata: ["exif", "gps"], action: "strip-on-reencode" });
  });
  test("a WebP with an EXIF chunk reports exif", () => {
    const payload = [...ascii("WEBP"), ...ascii("EXIF"), ...u32le(4), 1, 2, 3, 4];
    const file = new Uint8Array([...ascii("RIFF"), ...u32le(payload.length), ...payload]);
    expect(checkImageSafety(file)).toEqual({ ok: true, type: "webp", metadata: ["exif"], action: "strip-on-reencode" });
  });
  test("a truncated file does not throw", () => {
    expect(checkImageSafety(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 40, 1]))).toMatchObject({ ok: true, type: "jpeg" });
  });
});

describe("Fraudy status", () => {
  test("Fraudy reads not connected without a key, and never claims a live answer", () => {
    expect(fraudyStatus({}).state).toBe("not_connected");
    expect(fraudyStatus({ LOADOUT_FRAUDY_KEY: "k" }).state).toBe("configured_unverified");
  });
});
