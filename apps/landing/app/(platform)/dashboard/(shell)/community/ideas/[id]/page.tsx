import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DataList, DataRow } from "@/components/ui/Data";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { IdeaStatusTag, UpvoteButton } from "@/app/_components/platform/community/IdeaRow";
import { BackLink } from "@/app/_components/platform/community/Parts";
import { COMMUNITY_HOME, findIdea } from "@/lib/platform/community";
import { requireViewer } from "@/lib/platform/session";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const idea = findIdea((await params).id);
  return { title: idea ? `${idea.title} - LOADOUT` : "Suggestion - LOADOUT" };
}

// One idea, read only: what was asked, its status and vote count, and the team's reply once it is not open. An unknown id is
// a 404.
export default async function IdeaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireViewer();
  const { id } = await params;
  const idea = findIdea(id);
  if (!idea) notFound();

  return (
    <>
      <CommunityHead title={idea.title} sample back={<BackLink href={`${COMMUNITY_HOME}/ideas`}>Back to Suggestions</BackLink>} />

      <article className="cm-detail pf-paper pf-z-sheet">
        <p className="cm-detail-body">{idea.body}</p>
        <DataList className="cm-facts">
          <DataRow label="Status">
            <IdeaStatusTag status={idea.status} />
          </DataRow>
          <DataRow label="Votes" mono>{idea.votes}</DataRow>
          <DataRow label="Posted by">{idea.handle}</DataRow>
        </DataList>

        {idea.note ? (
          <section className="cm-reply" aria-labelledby="cm-reply-title">
            <h2 id="cm-reply-title" className="pf-z-heading">Team reply</h2>
            <p>{idea.note}</p>
          </section>
        ) : null}

        <div className="cm-vote-bar">
          <UpvoteButton title={idea.title} />
          <p className="cm-closed">Voting opens with the community release. Nothing here is saved.</p>
        </div>
      </article>
    </>
  );
}
