// The staff session for the reviewer site. Pixl keeps a signed cookie with the Slack id; LOADOUT's session is the signed-in
// person (readViewer in lib/platform/session.ts). Nothing here is signed or stored.
//
// Two identities are kept apart on purpose:
// - personId is the stable Person id. Every access decision (the team-log overlay, claims, locks, holds, self-review, buyer
//   details) keys on it, so two people with the same display name can never share a role or a claim.
// - slackId is the id the desk's rows name people by (claims, holds, reservations, history labels) and the invented sample
//   fixtures use. For a local test account it is the fixture handle; for a real account it is the Person id (staffIdFor in
//   sample/role-grants.ts, the same rule lib/real.ts applies to database rows). It grants nothing, and names are shown apart.
// A person with no role at all has no staff session (null), so every guard answers the plain 404.
import { cache } from "react";
import { readViewer } from "@/lib/platform/session";
import { deskViewer } from "@/lib/platform/review";
import { staffIdFor } from "./sample/role-grants";

export interface AdminSession {
  slackId: string;
  personId: string;
  name: string;
}

// The one place a Viewer becomes a staff session. Pure, so the same-name identity rule can be unit tested without a request.
export function sessionFor(viewer: { id: string; email: string; displayName: string; access: Parameters<typeof deskViewer>[0] | null }): AdminSession {
  return {
    slackId: staffIdFor(viewer.id, viewer.email),
    personId: viewer.id,
    name: viewer.displayName,
  };
}

export const getSession = cache(async (): Promise<AdminSession | null> => {
  const viewer = await readViewer();
  if (!viewer?.access) return null;
  return sessionFor(viewer);
});
