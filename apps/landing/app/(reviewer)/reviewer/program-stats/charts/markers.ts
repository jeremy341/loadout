// A period's events and news as a TrendChart marker. Server safe.
import { markersOn, type Mark, type Period } from "@/lib/platform/program-markers";
import { dayLabel } from "./tips";

const SHOWN = 4;

export function chartMarkers(periods: readonly Period[], marks: readonly Mark[]) {
  return markersOn(periods, marks).map(({ index, marks: inside }) => {
    const events = inside.filter((m) => m.kind === "event").length;
    const news = inside.length - events;
    const letter = (name: string, n: number) => (n ? `${name}${n > 1 ? n : ""}` : "");
    return {
      at: index,
      label: [letter("E", events), letter("N", news)].filter(Boolean).join(" "),
      tip: {
        title: "Coincided with",
        value: inside.length === 1 ? inside[0]!.title : `${inside.length} events and posts`,
        rows: inside.length === 1 ? undefined : inside.slice(0, SHOWN).map((m) => ({ label: m.title, value: dayLabel(m.day) })),
        share: inside.length === 1 ? `${inside[0]!.kind === "event" ? "Event" : "News"}, ${dayLabel(inside[0]!.day)}` : undefined,
        note: inside.length > SHOWN ? `And ${inside.length - SHOWN} more.` : undefined,
      },
    };
  });
}
