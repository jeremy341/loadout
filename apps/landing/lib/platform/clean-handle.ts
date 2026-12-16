// A handle typed or sent by a client: trimmed and lower-cased, or "" when it is not a string.
export function cleanHandle(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}
