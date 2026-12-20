import { shopItemById, type ShopItem } from "@/lib/platform/shop";
import { heroCopy } from "../../site-content";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";
import { DocsButton } from "./DocsButton";
import { HeroOrbit, type Gear } from "./HeroOrbit";
import { HeroTerminal } from "./HeroTerminal";
import { ScrambleHeadline } from "./ScrambleHeadline";
import { RSVP_ENABLED, RSVP_URL } from "./rsvp-url";

// The hero (.ulpi/design/homepage-redesign.md): one line, what it means, two buttons and the gear itself, laid out like
// Throttle's hero with LOADOUT's own words. The photos are planned prizes (Pixl, MIT, docs/source-audit/ATTRIBUTION.md),
// cut out like zine stickers so the first screen shows what you build toward. Owner, 19 Dec 2026: the left side is
// only the headline, its blue line and the buttons; the draft status is said in the FAQ and the footer.
// Owner, 20 Dec 2026: the right side is a ball of six prizes turning along a spiral (HeroOrbit.tsx). Names and Ore prices come
// from the shop catalog; the photos are the same cut-outs the Prizes carousel uses.
const GEAR_SOURCES = [
  { id: "raspberry-pi-5", photo: "rpi", width: 800, height: 592 },
  { id: "bambu-a1-mini", photo: "a1-mini", width: 666, height: 800 },
  { id: "framework-16", photo: "framework-16", width: 548, height: 560 },
  { id: "esp32-starter-kit", photo: "esp32", width: 500, height: 484 },
  { id: "soldering-iron-kit", photo: "soldering-iron", width: 508, height: 525 },
  { id: "domain", photo: "domain-grant", width: 800, height: 800 },
] as const;
const GEAR: Gear[] = GEAR_SOURCES.map(({ id, photo, width, height }) => {
  const { name, baseOre } = shopItemById(id) as ShopItem;
  return { photo, width, height, label: name, ore: baseOre.toLocaleString("en-US") };
});

// The terminal line types the worked example from How it works. The Ore price comes from the shop catalog, and the hours are
// the price at 10 Ore an hour, the same sum the prizes use.
const EXAMPLE = shopItemById("raspberry-pi-5") as ShopItem;
const EXAMPLE_HOURS = Math.round(EXAMPLE.baseOre / 10);
const EXAMPLE_ORE = EXAMPLE.baseOre.toLocaleString("en-US");

export function Hero() {
  return (
    <section className="zhero" aria-labelledby="hero-title">
      <AsciiField html={ART["hero-left"]} side="left" solid={{ shape: "gear", cols: 36, rows: 18 }} />
      <AsciiField html={ART["hero-right"]} side="right" solid={{ shape: "planet", cols: 40, rows: 20 }} />
      <div className="zhero-text">
        <ScrambleHeadline
          label={`${heroCopy.headline} ${heroCopy.accent}`}
          lines={[{ text: heroCopy.headline, className: "zhero-line" }, { text: heroCopy.accent, className: "zhero-accent" }]}
        />
        <div className="zhero-actions">
          <a className="btn pri hero-btn" href={RSVP_URL}>
            {RSVP_ENABLED ? "RSVP NOW →" : "EXPLORE TRACKS →"}
          </a>
          <DocsButton />
        </div>
        <HeroTerminal
          text={`example: ${EXAMPLE_HOURS} h → ${EXAMPLE_ORE} Ore → Raspberry Pi 5`}
          spoken={`Example: ${EXAMPLE_HOURS} approved hours earn ${EXAMPLE_ORE} Ore, the working price of a Raspberry Pi 5.`}
        />
      </div>
      <HeroOrbit gear={GEAR} />
    </section>
  );
}
