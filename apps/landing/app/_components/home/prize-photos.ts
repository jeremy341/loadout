/// <reference types="next/image-types/global" />

import a1Mini from "@/public/loadout/prizes/a1-mini.webp";
import domainGrant from "@/public/loadout/prizes/domain-grant.webp";
import esp32 from "@/public/loadout/prizes/esp32.webp";
import framework16 from "@/public/loadout/prizes/framework-16.webp";
import rpi from "@/public/loadout/prizes/rpi.webp";
import solderingIron from "@/public/loadout/prizes/soldering-iron.webp";

// The homepage's prize pictures, imported instead of addressed by path: the build puts a hash of the picture in its address, so
// browsers keep it for a year and still get a changed picture at once.
export const PRIZE_PHOTOS = { "a1-mini": a1Mini, "domain-grant": domainGrant, esp32, "framework-16": framework16, rpi, "soldering-iron": solderingIron } as const;
export type PrizePhoto = keyof typeof PRIZE_PHOTOS;
