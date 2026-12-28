import Image from "next/image";
import Link from "next/link";
import { TRACK_BUILDS } from "@/app/_components/home/tracks-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { TRACKS, type Hours, type Track } from "@/lib/platform/progress";
import { trackSlug } from "@/lib/platform/tracks";
import { LevelStrip } from "./LevelStrip";
import "./tracks.css";

// One track as plain props: the name and what it is, the four tracks to switch between, one level sheet (the level, approved hours, XP,
// the discount earned and the twenty levels sideways), then two links to the docs. The builder's projects are not repeated here: they
// live on the Projects page.
export function TrackView({ track, hours, xp }: Readonly<{ track: Track; hours: Hours; xp: number }>) {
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

      <Tabs className="pf-track-switch" label="Switch track" value={track} items={TRACKS.map((item) => ({ key: item, label: item, href: `/dashboard/tracks/${trackSlug(item)}` }))} />

      <LevelStrip track={track} hours={hours} xp={xp} />

      <ul className="pf-track-links">
        <DocsLink href="/docs/progress#levels" sprite="xp-star" title="How levels work" text="Hours, levels and discounts" />
        <DocsLink href="/docs/tracks" sprite="list" title={`What counts in ${track}`} text="Which projects raise this track" />
      </ul>
    </div>
  );
}

function DocsLink({ href, sprite, title, text }: Readonly<{ href: string; sprite: string; title: string; text: string }>) {
  return (
    <li>
      <Link className="pf-track-link pf-plate pf-plate-open" href={href}>
        <Image className="pf-z-icon pf-z-ornament" src={`/loadout/sprites/${sprite}.png`} alt="" width={32} height={32} unoptimized />
        <span className="pf-track-link-title">{title}</span>
        <span className="pf-track-link-text">{text}</span>
        <span className="pf-track-link-arrow" aria-hidden="true">→</span>
      </Link>
    </li>
  );
}
