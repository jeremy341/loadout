import { HardwareFunding } from "@/app/_components/platform/HardwareFunding";
import { ProjectShow } from "@/app/_components/platform/ProjectShow";
import { Panel } from "@/components/ui/Panel";
import { ENTRIES, PHOTOS } from "./drill-bot";
import { PreviewShell } from "./shell";

export default function ProjectScreen({ approved = false }: Readonly<{ approved?: boolean }>) {
  return (
    <PreviewShell current="/dashboard/projects">
      <ProjectShow
        project={{ id: "drill-bot", title: "Drill Bot", description: "A small rig that keeps its own drill level while it cuts, built from two motors and a tilt sensor.", track: "Hardware", status: approved ? "approved" : "logging", repoUrl: "https://github.com/drillbit/sample", demoUrl: null, rejectedAt: null, rejectReason: null }}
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

export function ApprovedProjectScreen() {
  return <ProjectScreen approved />;
}
