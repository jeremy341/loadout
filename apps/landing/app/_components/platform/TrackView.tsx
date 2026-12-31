import Link from "next/link";
import { TRACK_BUILDS } from "@/app/_components/home/tracks-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import {
  discountForHours,
  formatDiscount,
  hoursForLevel,
  hoursToNextLevel,
  LEVEL_CAP,
  LEVEL_HOURS,
  LEVEL_REWARDS,
  levelForHours,
  TRACKS,
  type Hours,
  type Track,
} from "@/lib/platform/progress";
import { shopHref } from "@/lib/platform/shop";
import { trackSlug } from "@/lib/platform/tracks";
import { LevelStrip, type LevelInfo } from "./LevelStrip";
import { TrackIcon } from "./TrackIcon";
import { TrackRequisitions } from "./TrackRequisitions";
import "./tracks.css";

// One track: the four tracks to switch between, what the track is, one sheet holding the builder's standing and the twenty levels,
// then this track's Field Requisitions. The builder's projects are not repeated here: they live on the Projects page. Approved hours
// and XP come from the builder's approved project rows; `used` is how many of this track's requisitions orders have spent.
export function TrackView({ track, hours, xp, used = 0 }: Readonly<{ track: Track; hours: Hours; xp: number; used?: number }>) {
  const build = TRACK_BUILDS.find((item) => item.name === track);
  const level = levelForHours(hours.approved);
  const next = level < LEVEL_CAP ? level + 1 : null;
  const missing = hoursToNextLevel(hours.approved);
  const from = hoursForLevel(level);
  const span = next ? LEVEL_HOURS[next - 1] - from : 0;
  const fill = span > 0 ? Math.min(100, Math.max(0, ((hours.approved - from) / span) * 100)) : 0;
  const pendingFill = span > 0 ? Math.min(100 - fill, (Math.min(hours.pending, from + span - hours.approved) / span) * 100) : 0;
  const discount = formatDiscount(discountForHours(hours.approved));

  const levels: LevelInfo[] = LEVEL_HOURS.map((needed, index) => {
    const n = index + 1;
    const state = n <= level ? "done" : n === next ? "next" : "locked";
    return {
      level: n,
      hours: needed,
      state,
      requisition: n in LEVEL_REWARDS,
      discount: formatDiscount(discountForHours(needed)),
      fill: state === "next" ? fill : 0,
      pendingFill: state === "next" ? pendingFill : 0,
    };
  });

  return (
    <div className="pf-track-page" data-track={trackSlug(track)}>
      <Link className="pf-back" href="/dashboard/projects">
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Back to projects
      </Link>

      <Tabs className="pf-track-switch" label="Switch track" value={track} items={TRACKS.map((item) => ({ key: item, label: item, href: `/dashboard/tracks/${trackSlug(item)}` }))} />

      <div className="pf-track-name">
        <TrackIcon track={track} large />
        <PageHeader title={track} lead={build?.text} />
      </div>

      <section className="pf-lvstrip pf-paper" aria-labelledby="strip-heading">
        <h2 id="strip-heading" className="pf-sr">
          Levels
        </h2>
        <div className="pf-track-standing">
          <p>
            <span className="pf-strip-n">LV.{level}</span>
            {level === LEVEL_CAP ? <span className="pf-strip-max">MAX</span> : null}
            <span className="pf-strip-hint">{xp} XP</span>
          </p>
          <p className="pf-track-off" data-empty={level === 0 || undefined}>
            <span className="pf-strip-off-value" role="img" aria-label={`${discount} off ${track} prizes, at level ${level}, from ${hours.approved} approved hours`}>
              {discount}
            </span>
            <span className="pf-strip-off-note">off {track} prizes</span>
          </p>
          <div className="pf-strip-bar">
            <span className="pf-strip-next">{missing === null ? "Top level reached" : `${Math.round(missing * 100) / 100} H to LV.${level + 1}`}</span>
            <span className="pf-strip-bar-track" aria-hidden="true">
              <span className="pf-strip-bar-fill" style={{ width: `${next ? fill : 100}%` }} />
              {pendingFill > 0 ? <span className="pf-strip-bar-pending" style={{ left: `${fill}%`, width: `${pendingFill}%` }} /> : null}
            </span>
            {hours.pending > 0 ? <span className="pf-strip-wait">{hours.pending} H waiting for review</span> : null}
          </div>
        </div>

        <LevelStrip levels={levels} start={Math.max(0, (next ?? level) - 1)} />
      </section>

      <TrackRequisitions track={track} hours={hours} used={used} shopHref={shopHref({ q: "", tag: track, sort: "featured", afford: false })} />
    </div>
  );
}
