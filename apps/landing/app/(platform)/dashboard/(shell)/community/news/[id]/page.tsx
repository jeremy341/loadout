import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "@/app/_components/platform/community-era.css";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { BackLink } from "@/app/_components/platform/community/Parts";
import { utcDay } from "@/app/_components/platform/community/dates";
import { COMMUNITY_HOME } from "@/lib/platform/community";
import { getNewsItem } from "@/lib/platform/community-data";
import { requireViewer } from "@/lib/platform/session";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const item = await getNewsItem((await params).id);
  return { title: item ? `${item.title} - LOADOUT` : "News - LOADOUT" };
}

// One programme note in full: its date and author, then the text as the team wrote it (a blank line starts a new paragraph).
// An unknown id is a 404.
export default async function NewsItemPage({ params }: { params: Promise<{ id: string }> }) {
  await requireViewer();
  const { id } = await params;
  const item = await getNewsItem(id);
  if (!item) notFound();

  const paragraphs = item.body.split(/\n\s*\n/).filter((text) => text.trim() !== "");

  return (
    <>
      <CommunityHead title={item.title} path={`${COMMUNITY_HOME}/news/${item.id}`} back={<BackLink href={`${COMMUNITY_HOME}/news`}>Back to News</BackLink>} />

      <article className="cm-era-note pf-paper pf-z-sheet">
        <p className="cm-when">
          <time dateTime={item.publishedAt.toISOString()}>{utcDay(item.publishedAt)}</time>{" "}
          <span>{item.authorHandle ? `By ${item.authorHandle}` : "Team note"}</span>
        </p>
        <div className="cm-era-note-text">
          {paragraphs.map((text, index) => (
            <p key={index}>{text}</p>
          ))}
        </div>
      </article>
    </>
  );
}
