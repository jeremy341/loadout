import { HardwareFunding } from "@/app/_components/platform/HardwareFunding";
import { ProjectShow } from "@/app/_components/platform/ProjectShow";
import { Panel } from "@/components/ui/Panel";
import type { JournalRow } from "@/lib/platform/journal-data";
import type { MediaPhoto } from "@/lib/platform/media-data";
import { PreviewShell } from "./shell";

const entry = (id: string, day: string, hours: number, title: string, body: string, approved = false): JournalRow => {
  const at = new Date(`2026-12-${day}T16:00:00Z`);
  return { id, projectId: "drill-bot", authorId: "drillbit", title, body, hours, keptMinutes: approved ? hours * 60 : null, status: approved ? "approved" : "pending", createdAt: at, updatedAt: at, editedAt: null };
};

const ENTRIES: JournalRow[] = [
  entry("e6", "27", 2, "Hammer action works", "The second motor now taps the bit forward while it turns. It took three tries to stop the frame from walking across the bench, and a strip of rubber under each foot fixed it."),
  entry("e5", "11", 2.5, "Second motor mount", "Printed the new mount at 40% infill. The first one bent under load, so this one has a rib down the back and two more screws."),
  entry("e4", "08", 3, "Tilt sensor reads true", "Filtered the sensor over ten samples. The angle is steady to half a degree, even with the drill running.", true),
  entry("e3", "05", 2, "Motor driver on a breadboard", "Wired the driver, checked each rail with the meter, then ran the motor both ways from a button.", true),
  entry("e2", "03", 3, "Frame drawn and printed", "Drew the frame in two halves so each one fits the print bed, and left room for the cable run.", true),
  entry("e1", "01", 2, "First sketch and parts list", "Sketched the rig, listed the parts and measured the drill body.", true),
];

// There is no stored media in a preview, so these ids step out of the media address to pictures the site already has.
const picture = (entryId: string, file: string, alt: string): Record<string, MediaPhoto[]> => ({ [entryId]: [{ id: `../../loadout/shop/${file}`, entryId, alt, width: 640, height: 640 }] });
const PHOTOS = {
  ...picture("e5", "robotics-kit.635735c9.webp", "Robot parts on a bench"),
  ...picture("e4", "sensor-kit.bc3d41d8.webp", "A set of small sensor boards"),
  ...picture("e3", "breadboard-kit.c321b61c.webp", "A breadboard with jumper wires"),
};

export default function ProjectScreen() {
  return (
    <PreviewShell current="/dashboard/projects">
      <ProjectShow
        project={{ id: "drill-bot", title: "Drill Bot", description: "A small rig that keeps its own drill level while it cuts, built from two motors and a tilt sensor.", track: "Hardware", status: "logging", repoUrl: "https://github.com/drillbit/sample", demoUrl: null, rejectedAt: null, rejectReason: null }}
        cover={null}
        hours={{ logged: 14.5, journal: 14.5, approved: 10, sample: false }}
        ship={{ label: "Ship · 1 left", next: false, stamp: false }}
        open
        entries={ENTRIES}
        photos={PHOTOS}
        equipped={[{ id: "use-1", title: "shaftfs", status: "confirmed" }]}
        slotsClosed={false}
        collaborators={[{ handle: "juniper", status: "accepted" }, { handle: "moss", status: "invited" }]}
        tab="journal"
        // The live panels ask the server for their data when they open, so the preview shows only what needs none.
        panels={{
          hardware: <Panel title="Hardware costs" className="pf-op-tab-panel"><HardwareFunding /></Panel>,
          toolbelt: <Panel title="Project tool access" className="pf-op-tab-panel"><p className="pf-muted">Not part of this preview.</p></Panel>,
        }}
      />
    </PreviewShell>
  );
}
