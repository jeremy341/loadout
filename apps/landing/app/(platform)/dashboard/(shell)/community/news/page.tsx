import type { Metadata } from "next";
import "@/app/_components/platform/community-era.css";
import { EmptyState } from "@/components/ui/EmptyState";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { NewsList } from "@/app/_components/platform/community/NewsList";
import { listNews } from "@/lib/platform/community-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "News - LOADOUT" };

// Programme notes from the team, newest first. Each title opens the note in full.
export default async function NewsPage() {
  await requireViewer();
  const items = await listNews();

  return (
    <>
      <CommunityHead title="News">Programme notes from the team, newest first.</CommunityHead>

      {items.length === 0 ? (
        <EmptyState className="pf-paper">No news yet. The team writes a note here whenever there is something to tell builders.</EmptyState>
      ) : (
        <NewsList items={items} headingLevel={2} />
      )}
    </>
  );
}
