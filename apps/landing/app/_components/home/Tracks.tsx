import Image from "next/image";
import { TRACK_SPRITES } from "../platform/TrackIcon";
import { ANY_SHAPE_NOTE, TRACK_BUILDS } from "./tracks-data";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";

// Pick your track (.ulpi/design/homepage-redesign.md): four paper tiles, each with the track's own sprite (the same four as the dashboard), its name and what it
// takes. Owner, 19 Dec 2026: less template-like, so each tile is a slightly tilted sheet with a numbered ink tab, like a
// divider in a field binder, and no coloured stripe.
export function Tracks() {
  return (
    <section className="zsec" id="tracks" aria-labelledby="tracks-title">
      <AsciiField html={ART["tracks"]} side="right" top="70px" solid={{ shape: "chip", cols: 36, rows: 18 }} />
      <h2 className="zh2" id="tracks-title">Pick your track</h2>
      <ul className="ztracks">
        {TRACK_BUILDS.map((track, index) => (
          <li className="zsheet ztrack" data-track={track.name.toLowerCase()} data-n={String(index + 1).padStart(2, "0")} key={track.name}>
            <Image className="ztrack-ic" src={`/loadout/sprites/${TRACK_SPRITES[track.name.toLowerCase()]}.png`} alt="" width={32} height={32} unoptimized />
            <h3 className="zh3">{track.name}</h3>
            <p>{track.short}</p>
            <ul className="ztrack-makes" aria-label={`${track.name} projects`}>
              {track.makes.map((make) => <li key={make}>{make}</li>)}
            </ul>
          </li>
        ))}
      </ul>
      <p className="znote">{ANY_SHAPE_NOTE}</p>
      <p className="znote">One track per project. All of its approved hours level up that track.</p>
    </section>
  );
}
