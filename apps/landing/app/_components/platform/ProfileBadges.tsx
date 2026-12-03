import { trackLevelCards } from "@/lib/platform/profile-view";
import { TrackIcon } from "./TrackIcon";
import { hoursForLevel, LEVEL_CAP, LEVEL_HOURS, sampleTrackHours } from "@/lib/platform/progress";
import "./profile.css";

// Track levels: one stat sheet per track with its icon, name, level out of 20, approved hours and a thin bar for how far the builder
// is from the next level. Levels and hours are public, so a visitor sees the same list. The top level is a full bar.
function levelFill(level: number, approved: number): number {
  if (level >= LEVEL_CAP) return 100;
  const from = hoursForLevel(level);
  const span = LEVEL_HOURS[level] - from;
  return span > 0 ? Math.min(100, Math.max(0, ((approved - from) / span) * 100)) : 0;
}

export function ProfileBadges() {
  const cards = trackLevelCards(sampleTrackHours);
  return (
    <section className="pf-pr-section" aria-labelledby="track-levels-heading">
      <h2 id="track-levels-heading" className="pf-z-heading">Track levels</h2>
      <ul className="pf-sp-levels">
        {cards.map((card) => (
          <li key={card.track} className="pf-sp-level pf-paper" data-track={card.track.toLowerCase()}>
            <TrackIcon track={card.track} />
            <span className="pf-sp-level-name">{card.track}</span>
            <span className="pf-sp-level-lv pf-z-figure" data-size="md">{card.label}</span>
            <span className="pf-sp-level-hours pf-z-label">{card.approved} h approved</span>
            <span className="pf-sp-level-bar" aria-hidden="true">
              <span style={{ width: `${levelFill(card.level, card.approved)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
