import { ProjectEditView } from "@/app/_components/platform/ProjectEditView";
import { PreviewShell } from "./shell";

export default function ProjectEditScreen() {
  return (
    <PreviewShell current="/dashboard/projects">
      <ProjectEditView
        project={{ id: "drill-bot", title: "Drill Bot", description: "A small rig that keeps its own drill level while it cuts, built from two motors and a tilt sensor.", capabilityStatement: null, openSourceLicense: "MIT", track: "Hardware", status: "logging", repoUrl: "https://github.com/drillbit/sample", demoUrl: null }}
        open
        uploadsOn
        hours={{ approved: 10, pending: 0 }}
        cover={null}
        coding={{ connected: true, sample: true, totalHours: 4.5, projects: [{ name: "drill-bot-firmware", hours: 4.5, here: true, elsewhere: null }, { name: "drill-bot-site", hours: 1.2, here: false, elsewhere: null }, { name: "logbook", hours: 6, here: false, elsewhere: "Logbook" }] }}
        collaborators={[{ handle: "juniper", status: "accepted" }, { handle: "moss", status: "invited" }]}
        pinned={false}
        pinnedCount={1}
        deleteRefusal="This project has approved hours, so it can't be deleted."
      />
    </PreviewShell>
  );
}
