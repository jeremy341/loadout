import { headers } from "next/headers";
import { sharedJournalPath } from "@/lib/platform/journal-share";
import { publicOrigin } from "@/lib/platform/public-origin";
import { createJournalShareLink, regenerateJournalShareLink, revokeJournalShareLink } from "../actions-review";
import { ActionButton, Details } from "../_ui/ui";

// The public journal link of a real ship, on its Actions tab. Only owners and final reviewers are shown it, and the page that
// renders this has already checked that; the actions check again. The link is made at final approval; an owner can make one for an
// approved ship that has none. The address is on the main site, never on the review host.
export async function JournalShareLink({
  seq,
  projectId,
  token,
  isOwner,
}: Readonly<{ seq: number; projectId: string; token: string | null; isOwner: boolean }>) {
  const host = ((await headers()).get("host") ?? "localhost").replace(/^review\./, "");
  const url = token ? `${publicOrigin(new Request(`http://${host}`))}${sharedJournalPath(projectId, token)}` : null;
  const hidden = <input type="hidden" name="projectId" value={seq} />;

  return (
    <Details summary="Journal share link">
      <div className="flex flex-col gap-3">
        <p className="hc-caption text-sm">
          A page with this project&apos;s journal entries and nothing else, for an auditor. Anyone who has the address can read it
          without signing in.
        </p>
        {url ? (
          <>
            <a href={url} target="_blank" rel="noopener noreferrer" className="hc-link break-all text-sm">
              {url}
            </a>
            {isOwner && (
              <div className="flex flex-wrap gap-3">
                <form action={regenerateJournalShareLink}>
                  {hidden}
                  <ActionButton variant="outline" pendingLabel="Replacing..." confirm="Replace this link? The old address stops working.">
                    New link
                  </ActionButton>
                </form>
                <form action={revokeJournalShareLink}>
                  {hidden}
                  <ActionButton variant="outline" pendingLabel="Revoking..." confirm="Revoke this link? Anyone holding it loses access.">
                    Revoke
                  </ActionButton>
                </form>
              </div>
            )}
          </>
        ) : (
          <form action={createJournalShareLink}>
            {hidden}
            <ActionButton variant="outline" pendingLabel="Creating...">
              Create link
            </ActionButton>
          </form>
        )}
      </div>
    </Details>
  );
}
