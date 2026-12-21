// Ported from Pixl's lib/mcp/safe.ts: the text and number guards every MCP response goes through. Pixl's file also holds its SQL
// queries; LOADOUT's tools read through the dashboard's own data functions instead (./sources.ts), so only the guards are kept.
//
// Every response field is built from an explicit allowlist in ./tools.ts, never by passing a row through, so a field added to a
// dashboard row later cannot silently start leaking. Deliberately absent, for every role: legal names, birthdays, ages, addresses,
// emails, phone numbers, Hackatime and OAuth tokens, review notes and AI review text.

// Strip C0/C1 control characters (including ANSI escapes) so builder-authored
// text cannot rewrite a terminal or the MCP client's UI, then cap length.
// Text is still untrusted data: tool descriptions tell the model never to
// treat it as instructions.
export function safeText(raw: unknown, max: number): string {
  return String(raw ?? "")
    // OSC and CSI control sequences, including ANSI colours.
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
    // Bidi overrides/isolates can visually reorder builder-authored text.
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    // Remaining C0/C1 control characters.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "")
    .trim()
    .slice(0, max);
}

export function finiteNumber(raw: unknown, fallback = 0): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function isoOrNull(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const date = raw instanceof Date ? raw : new Date(String(raw));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// An http(s) address or null. Anything else (javascript:, data:, a bare word) is dropped.
export function safeHttp(raw: unknown): string | null {
  const text = safeText(raw, 2048);
  try {
    const u = new URL(text);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}
