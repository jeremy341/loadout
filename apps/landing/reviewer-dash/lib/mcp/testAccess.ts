import { resolvePersonAccess } from "@/lib/reviewer/access";
import type { AdminAccess } from "../roles";

// Builds an AdminAccess for the MCP tests the way ./access.ts does for a real person: resolvePersonAccess over the role grants.
export function testAccess(personId: string, roles: string[], opts: { owner?: boolean } = {}): AdminAccess {
  const email = `${personId}@example.test`;
  const resolved = resolvePersonAccess({ id: personId, email, roles }, opts.owner ? [email] : [], []);
  if (!resolved) throw new Error(`no access for ${personId}`);
  const { personId: _id, ...flags } = resolved;
  void _id;
  return { session: { slackId: personId, personId, name: personId }, ...flags };
}
