import { TRACK_BUILDS } from "./tracks-data";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";

// Pick your track (.ulpi/design/homepage-redesign.md): four paper tiles, each with its sprite, its name and one real
// example. Owner, 19 Dec 2026: less template-like, so each tile is a slightly tilted sheet with a numbered ink tab, like a
// divider in a field binder, and no coloured stripe.
export function Tracks() {
  return (
    <section className="zsec" id="tracks" aria-labelledby="tracks-title">
      <AsciiField html={ART["tracks"]} side="right" top="70px" />
      <h2 className="zh2" id="tracks-title">Pick your track</h2>
      <ul className="ztracks">
        {TRACK_BUILDS.map((track, index) => (
          <li className="zsheet ztrack" data-track={track.name.toLowerCase()} data-n={String(index + 1).padStart(2, "0")} key={track.name}>
            <svg className="ic l" viewBox="0 0 32 32" aria-hidden="true">
              <use href={"#i-" + track.icon}></use>
            </svg>
            <h3 className="zh3">{track.name}</h3>
            <p><span className="ztrack-eg">e.g.</span> {track.short}</p>
          </li>
        ))}
      </ul>
      <p className="znote">One track per project. All of its Track XP goes to that track.</p>
    </section>
  );
}
