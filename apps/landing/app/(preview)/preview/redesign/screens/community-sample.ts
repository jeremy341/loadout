import type { EventRow } from "@/lib/platform/community-data";

const DAY = 86_400_000;

// Made-up team events: two ahead of `now` and one behind it, so the preview always has a planned and a past list.
export function sampleEvents(now: Date): EventRow[] {
  const day = Math.floor(now.getTime() / DAY) * DAY;
  const event = (id: string, days: number, hour: number, title: string, body: string, rsvpCount: number, viewerGoing: boolean, kind = "show_and_tell"): EventRow => {
    const startsAt = new Date(day + days * DAY + hour * 3_600_000);
    return { id, title, body, kind, startsAt, endsAt: new Date(startsAt.getTime() + 2 * 3_600_000), rsvpCount, viewerGoing };
  };
  return [
    event("bench-night", 6, 18, "Bench night", "Bring something half built. Ten minutes each, then help whoever is stuck.", 12, false),
    event("soldering", 13, 17, "Soldering for people who have not soldered", "What to buy, how hot, and how to undo a mistake. Watch, or follow along at your desk.", 5, true, "workshop"),
    event("small-things", -9, 18, "Small things that work", "Five builders showed something finished in under a week.", 21, false),
  ];
}
