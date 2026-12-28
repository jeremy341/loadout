import type { Metadata } from "next";
import "@/app/_components/platform/community-era.css";
import { EmptyState } from "@/components/ui/EmptyState";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { NewsList } from "@/app/_components/platform/community/NewsList";
import { COMMUNITY_HOME } from "@/lib/platform/community";
import { listNews } from "@/lib/platform/community-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "News - LOADOUT" };

// Programme notes from the team, newest first. Each title opens the note in full.
export default async function NewsPage() {
  await requireViewer();
  const items = await listNews();

  return (
    <>
      <CommunityHead title="News" path={`${COMMUNITY_HOME}/news`}>Programme notes from the team, newest first.</CommunityHead>

      {items.length === 0 ? (
        <EmptyState className="pf-empty-wide">No news yet. The team writes a note here whenever there is something to tell builders.</EmptyState>
      ) : (
        <NewsList items={items} headingLevel={2} />
      )}
    </>
  );
}
