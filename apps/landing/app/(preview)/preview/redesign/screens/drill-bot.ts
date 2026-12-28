import type { JournalRow } from "@/lib/platform/journal-data";
import type { MediaPhoto } from "@/lib/platform/media-data";

// The made-up project that the project, journal and Edit screens share.
const entry = (id: string, day: string, hours: number, title: string, body: string, approved = false): JournalRow => {
  const at = new Date(`2026-12-${day}T16:00:00Z`);
  return { id, projectId: "drill-bot", authorId: "drillbit", title, body, hours, keptMinutes: approved ? hours * 60 : null, status: approved ? "approved" : "pending", createdAt: at, updatedAt: at, editedAt: null };
};

export const ENTRIES: JournalRow[] = [
  entry("e6", "27", 2, "Hammer action works", "The second motor now taps the bit forward while it turns. It took three tries to stop the frame from walking across the bench, and a strip of rubber under each foot fixed it."),
  entry("e5", "11", 2.5, "Second motor mount", "Printed the new mount at 40% infill. The first one bent under load, so this one has a rib down the back and two more screws."),
  entry("e4", "08", 3, "Tilt sensor reads true", "Filtered the sensor over ten samples. The angle is steady to half a degree, even with the drill running.", true),
  entry("e3", "05", 2, "Motor driver on a breadboard", "Wired the driver, checked each rail with the meter, then ran the motor both ways from a button.", true),
  entry("e2", "03", 3, "Frame drawn and printed", "Drew the frame in two halves so each one fits the print bed, and left room for the cable run.", true),
  entry("e1", "01", 2, "First sketch and parts list", "Sketched the rig, listed the parts and measured the drill body.", true),
];

// There is no stored media in a preview, so these ids step out of the media address to pictures the site already has.
const picture = (entryId: string, file: string, alt: string): Record<string, MediaPhoto[]> => ({ [entryId]: [{ id: `../../loadout/shop/${file}`, entryId, alt, width: 640, height: 640 }] });
export const PHOTOS: Record<string, MediaPhoto[]> = {
  ...picture("e5", "robotics-kit.635735c9.webp", "Robot parts on a bench"),
  ...picture("e4", "sensor-kit.bc3d41d8.webp", "A set of small sensor boards"),
  ...picture("e3", "breadboard-kit.c321b61c.webp", "A breadboard with jumper wires"),
};

// One entry at its full length, for the entry page and the writer.
export const LONG_ENTRY = entry(
  "e4",
  "08",
  3,
  "Tilt sensor reads true",
  "The angle jumped by four degrees whenever the drill ran, so the rig kept correcting a tilt that was not there.\n\n## What I tried\n\n- Foam under the sensor board. It helped a little, then slid out.\n- A slower loop. The jumps got rarer but the rig reacted too late.\n- Averaging the last ten readings. This one stayed.\n\nThe angle now holds to **half a degree** with the drill at full speed. The dead end cost an hour: I had the sensor upside down, so *up* was down in the first two tests.\n\nNext I want to know what happens when the bit catches.",
  true,
);

export const WRITER_PROJECT = { id: "drill-bot", title: "Drill Bot", track: "Hardware", status: "logging", rejected: false, handle: "drillbit" };
