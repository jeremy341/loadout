import { headers } from "next/headers";
import { db } from "@/lib/platform/db";
import { sharedJournalPath } from "@/lib/platform/journal-share";
import { shareToken } from "@/lib/platform/journal-share-data";
import { publicOrigin } from "@/lib/platform/public-origin";
import { createJournalShareLink, regenerateJournalShareLink, revokeJournalShareLink } from "../actions-review";
import { ActionButton, Details } from "../_ui/ui";

// The public journal link of a real ship, on its Actions tab. The page that renders this has already checked that the viewer may
// read the ship; the actions check again. The address is on the main site, never on the review host.
export async function JournalShareLink({ seq, isOwner }: Readonly<{ seq: number; isOwner: boolean }>) {
  const project = await db().project.findUnique({ where: { seq }, select: { id: true } });
  if (!project) return null;
  const token = await shareToken(project.id);
  const host = ((await headers()).get("host") ?? "localhost").replace(/^review\./, "");
  const url = token ? `${publicOrigin(new Request(`http://${host}`))}${sharedJournalPath(project.id, token)}` : null;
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
