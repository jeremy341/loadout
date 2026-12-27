// How a person is named anywhere outside the staff web pages: the MCP and Slack. Their handle, or a neutral stand-in with their id.
// Never the display name (it starts as the legal name from Hack Club Auth) and never the email.
import { db } from "./db";

export const builderLabel = (handle: string | null | undefined, id: string | null | undefined): string =>
  handle?.trim() || (id ? `a builder (${id})` : "a builder");

// person id -> handle, for those who picked one.
export async function handlesById(ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const rows = wanted.length ? await db().person.findMany({ where: { id: { in: wanted }, handle: { not: null } }, select: { id: true, handle: true } }) : [];
  return new Map(rows.map((row) => [row.id, row.handle!]));
}
