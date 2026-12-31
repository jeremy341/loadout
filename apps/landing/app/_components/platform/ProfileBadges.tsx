import { trackLevelCards } from "@/lib/platform/profile-view";
import { SectionLine } from "./SectionLine";
import { TrackIcon } from "./TrackIcon";
import { hoursForLevel, LEVEL_CAP, LEVEL_HOURS, type TrackProgress } from "@/lib/platform/progress";
import "./profile.css";

// Track levels: one plate split into four, one part per track, with its icon, name, level out of 20, approved hours, XP and a thin bar for how far the builder
// is from the next level. These values are public, so a visitor sees the same list. The top level is a full bar.
function levelFill(level: number, approved: number): number {
  if (level >= LEVEL_CAP) return 100;
  const from = hoursForLevel(level);
  const span = LEVEL_HOURS[level] - from;
  return span > 0 ? Math.min(100, Math.max(0, ((approved - from) / span) * 100)) : 0;
}

export function ProfileBadges({ progress }: Readonly<{ progress: readonly TrackProgress[] }>) {
  const cards = trackLevelCards((track) => progress.find((row) => row.track === track) ?? { approved: 0, xp: 0 });
  return (
    <section className="pf-pr-section" aria-labelledby="track-levels-heading">
      <SectionLine id="track-levels-heading" title="Track levels" />
      <ul className="pf-sp-levels pf-plate">
        {cards.map((card) => (
          <li key={card.track} className="pf-sp-level" data-track={card.track.toLowerCase()}>
            <TrackIcon track={card.track} />
            <span className="pf-sp-level-name">{card.track}</span>
            <span className="pf-sp-level-lv pf-z-figure">{card.label}</span>
            <span className="pf-sp-level-hours pf-z-label">{card.approved} h approved · {card.xp} XP</span>
            <span className="pf-sp-level-bar" aria-hidden="true">
              <span style={{ width: `${levelFill(card.level, card.approved)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
