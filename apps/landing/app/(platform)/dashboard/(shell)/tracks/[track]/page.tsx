import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TRACK_BUILDS } from "@/app/_components/home/tracks-data";
import { LevelStrip } from "@/app/_components/platform/LevelStrip";
import "@/app/_components/platform/tracks.css";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/Tabs";
import { TRACKS } from "@/lib/platform/progress";
import { trackProgressForPerson } from "@/lib/platform/progress-data";
import { requireViewer } from "@/lib/platform/session";
import { trackBySlug, trackSlug } from "@/lib/platform/tracks";

export const metadata: Metadata = { title: "Track - LOADOUT" };

// One track: the name and what it is, a row to switch to another track, one wide level strip (the level, approved hours, XP, the
// discount earned and the twenty levels sideways), then two links to the docs. The builder's projects are not repeated here: they live
// on the Projects page.
export default async function TrackPage({ params }: { params: Promise<{ track: string }> }) {
  const viewer = await requireViewer();
  const { track: slug } = await params;
  const track = trackBySlug(slug);
  if (!track) notFound();

  const progress = await trackProgressForPerson(viewer.id);
  const hours = progress.find((row) => row.track === track) ?? { approved: 0, pending: 0, xp: 0 };
  const build = TRACK_BUILDS.find((item) => item.name === track);

  return (
    <div className="pf-track-page" data-track={trackSlug(track)}>
      <Link className="pf-back" href="/dashboard/projects">
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Back to projects
      </Link>

      <PageHeader title={track} lead={build?.text} />

      <SegmentedControl label="Switch track" value={track} items={TRACKS.map((item) => ({ key: item, label: item, href: `/dashboard/tracks/${trackSlug(item)}` }))} />

      <LevelStrip track={track} hours={hours} xp={hours.xp} />

      <ul className="pf-track-links">
        <li>
          <Link className="pf-track-link pf-paper" href="/docs/progress#levels">
            <Image className="pf-z-icon pf-z-ornament" src="/loadout/sprites/xp-star.png" alt="" width={32} height={32} unoptimized />
            <span className="pf-track-link-title">How levels work</span>
            <span className="pf-track-link-text">Hours, levels and discounts</span>
            <span className="pf-track-link-arrow" aria-hidden="true">→</span>
          </Link>
        </li>
        <li>
          <Link className="pf-track-link pf-paper" href="/docs/tracks">
            <Image className="pf-z-icon pf-z-ornament" src="/loadout/sprites/list.png" alt="" width={32} height={32} unoptimized />
            <span className="pf-track-link-title">What counts in {track}</span>
            <span className="pf-track-link-text">Which projects raise this track</span>
            <span className="pf-track-link-arrow" aria-hidden="true">→</span>
          </Link>
        </li>
      </ul>
    </div>
  );
}
