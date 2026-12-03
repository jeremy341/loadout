// Where an error from creating an API key belongs on the form. The server answers with one sentence (lib/platform/api-keys.ts); this
// picks the field that sentence is about so the form can show it beside that field. Pure: no database, no framework.
//
// API:
//   keyErrorField(message) -> "name" | "scopes" | "expiry" | "form"
export type KeyErrorField = "name" | "scopes" | "expiry" | "form";

export function keyErrorField(message: string): KeyErrorField {
  if (/\bname\b/i.test(message)) return "name";
  if (/permission/i.test(message)) return "scopes";
  if (/expire|last at most/i.test(message)) return "expiry";
  return "form";
}
