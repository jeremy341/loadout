import type { Metadata } from "next";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { IdeaRow } from "@/app/_components/platform/community/IdeaRow";
import { IDEAS, sortIdeas } from "@/lib/platform/community";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Suggestions - LOADOUT" };

// The public suggestion board: suggestions for the program and the platform with a vote count and a status, most votes first.
// Voting is not open, so the upvote buttons are shown disabled. Shop suggestions and voting are excluded by plan 02, which the
// page says. There are no filter or sort rows (owner, 3 December 2026): the list is short and shows each status on its sheet.
export default async function IdeasPage() {
  await requireViewer();
  const ideas = sortIdeas(IDEAS, "top");

  return (
    <>
      <CommunityHead title="Suggestions" sample>Suggestions for the program and the platform.</CommunityHead>

      <ul className="cm-ideas">
        {ideas.map((idea) => (
          <IdeaRow key={idea.id} idea={idea} level={2} />
        ))}
      </ul>
      <p className="cm-closed cm-list-note">The shop takes no requests and has no voting. Voting opens with the community release. Nothing here is saved.</p>
    </>
  );
}
