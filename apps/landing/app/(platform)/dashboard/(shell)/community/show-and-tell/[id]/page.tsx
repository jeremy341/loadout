import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Callout } from "@/components/ui/Callout";
import { DataList, DataRow } from "@/components/ui/Data";
import { EmptyState } from "@/components/ui/EmptyState";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { BackLink } from "@/app/_components/platform/community/Parts";
import { COMMUNITY_HOME, communitySamplePreviewOn, findSession } from "@/lib/platform/community";
import { requireViewer } from "@/lib/platform/session";
import { trackSlug } from "@/lib/platform/tracks";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const session = findSession((await params).id);
  return { title: session ? `Session ${session.number}: ${session.title} - LOADOUT` : "Show & Tell session - LOADOUT" };
}

// One session: its theme and the projects shown. An upcoming session lists nothing and has no date; an unknown id is a 404.
export default async function ShowAndTellSessionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireViewer();
  const { id } = await params;
  const path = `${COMMUNITY_HOME}/show-and-tell/${id}`;
  const session = findSession(id);
  if (!session) {
    // With the sample preview on, an id that is not a sample session is a plain 404. Without it there are no sessions at all.
    if (communitySamplePreviewOn()) notFound();
    return (
      <>
        <CommunityHead title="Show & Tell" path={path} back={<BackLink href={`${COMMUNITY_HOME}/events#show-and-tell`}>Back to Events</BackLink>} />
        <EmptyState className="pf-empty-wide">Coming soon. There are no live Show &amp; Tell sessions yet.</EmptyState>
      </>
    );
  }

  return (
    <>
      <CommunityHead
        title={`Session ${session.number}: ${session.title}`}
        path={path}
        back={<BackLink href={`${COMMUNITY_HOME}/events#show-and-tell`}>Back to Show &amp; Tell</BackLink>}
      />

      <Callout tone="info" title="Sample preview">
        <p>This session and its builder/project details are examples, not a live event record.</p>
      </Callout>

      <article className="cm-detail cm-session-sheet pf-paper pf-z-sheet">
        <div>
          <p className="cm-detail-body">{session.summary}</p>
          <DataList className="cm-facts">
            <DataRow label="Status">{session.status === "past" ? "Held" : "Not scheduled"}</DataRow>
            {session.status === "upcoming" ? <DataRow label="Date">To be announced</DataRow> : null}
          </DataList>
        </div>

        {session.showcases.length === 0 ? (
          <p className="cm-note">No showcases are listed yet.</p>
        ) : (
          <section className="cm-shown" aria-labelledby="cm-shown-title">
            <h2 id="cm-shown-title" className="pf-z-heading">
              Shown
            </h2>
            <ul className="cm-showcases">
              {session.showcases.map((item) => (
                <li key={item.title} data-track={trackSlug(item.track)}>
                  <h3 className="pf-z-heading">{item.title}</h3>
                  <p>{item.note}</p>
                  <p className="cm-meta">
                    <span className="cm-track">{item.track}</span>
                    <span>by {item.handle}</span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </>
  );
}
