import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ExploreView } from "@/app/_components/platform/ExploreView";
import { countBookmarks } from "@/lib/platform/discover-data";
import { exploreHref, parseExploreParams } from "@/lib/platform/explore";
import { decodeCursor } from "@/lib/platform/explore-feed";
import { loadFeedPage } from "@/lib/platform/explore-feed-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Explore - LOADOUT" };

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireViewer();
  const raw = await searchParams;
  const { q, track, saved } = parseExploreParams(raw);
  const filter = { q, track, saved };
  const offset = decodeCursor(raw.cursor);
  const [savedCount, feed] = await Promise.all([countBookmarks(viewer.id), loadFeedPage(viewer.id, filter, offset)]);
  // A cursor past the end (an old link) goes back to the first page.
  if (feed.cards.length === 0 && offset > 0) redirect(exploreHref(filter));

  return <ExploreView filter={filter} savedCount={savedCount} feed={feed} offset={offset} />;
}
