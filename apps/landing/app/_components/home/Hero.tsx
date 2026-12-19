import Image from "next/image";
import Link from "next/link";
import { heroCopy } from "../../site-content";
import { RSVP_ENABLED, RSVP_URL } from "./rsvp-url";

// The hero (.ulpi/design/homepage-redesign.md): one line, what it means, two buttons and the gear itself, laid out like
// Throttle's hero with LOADOUT's own words. The photos are planned prizes (Pixl, MIT, docs/source-audit/ATTRIBUTION.md),
// cut out like zine stickers so the first screen shows what you build toward. Owner, 19 Dec 2026: the left side is
// only the headline, its blue line and the buttons; the draft status is said in the FAQ and the footer.
const STICKERS = [
  { photo: "rpi", width: 800, height: 592, label: "Raspberry Pi 5" },
  { photo: "a1-mini", width: 666, height: 800, label: "Bambu Lab A1 Mini 3D printer" },
  { photo: "framework-16", width: 548, height: 560, label: "Framework 16 laptop" },
] as const;

export function Hero() {
  return (
    <section className="zhero" aria-labelledby="hero-title">
      <div className="zhero-text">
        <h1 className="zhero-title" id="hero-title">
          <span className="zhero-line">{heroCopy.headline}</span>{" "}
          <span className="zhero-accent">{heroCopy.accent}</span>
        </h1>
        <div className="zhero-actions">
          <a className="btn pri hero-btn" href={RSVP_URL}>
            {RSVP_ENABLED ? "RSVP NOW →" : "EXPLORE TRACKS →"}
          </a>
          <Link className="btn hero-btn" href="/docs/start">
            READ THE DOCS
          </Link>
        </div>
      </div>
      <ul className="zhero-stack" aria-label="Gear you could build toward">
        {STICKERS.map(({ photo, width, height, label }) => (
          <li key={photo}>
            <Image className="zsticker" src={`/loadout/prizes/${photo}.webp`} alt={label} width={width} height={height} sizes="(min-width: 900px) 240px, 150px" />
          </li>
        ))}
      </ul>
    </section>
  );
}
