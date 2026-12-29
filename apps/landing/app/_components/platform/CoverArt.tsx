import { Orbit } from "@/components/ui/Orbit";
import "./cover-art.css";
import { TRACK_SPRITES } from "./TrackIcon";

// The picture of a project that has none: a page from the builder's notebook. Squared paper in the track's colour, the track's own
// pixel art stuck on it as a die-cut sticker, the project's first letter, and a measured edge. The sticker's tilt and place come from
// the title, so neighbouring cards differ and a project keeps the same picture. Decoration only: the name and track are always beside it.
function seedOf(text: string): number {
  let seed = 7;
  for (const char of text) seed = (seed * 31 + (char.codePointAt(0) ?? 0)) % 100003;
  return seed;
}

// An expedition passes its own `sprite`, which sits in the middle because no letter shares the page with it.
export function CoverArt({ track, title, initial, sprite: own }: Readonly<{ track: string | null; title: string; initial: string; sprite?: string }>) {
  const sprite = own ?? (track ? TRACK_SPRITES[track.toLowerCase()] : undefined);
  const seed = seedOf(`${title}|${initial}`);
  const tilt = ((seed % 7) - 3) * 3;
  const place = own ? 50 : 52 + (Math.floor(seed / 7) % 5) * 4;
  return (
    <span className="pf-cover-art" aria-hidden="true">
      {sprite ? <Orbit /> : null}
      {sprite ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pf-cover-sticker" src={`/loadout/sprites/${sprite}.png`} alt="" width={32} height={32} style={{ left: `${place}%`, rotate: `${tilt}deg` }} />
      ) : null}
      {initial ? <span className="pf-cover-mark">{initial}</span> : null}
    </span>
  );
}
