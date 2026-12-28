import type { ProjectsGridCardData } from "@/app/_components/platform/ProjectsGridCard";
import { ProjectsView } from "@/app/_components/platform/ProjectsView";
import { PreviewShell } from "./shell";

const REPO = "https://github.com/drillbit/sample";

const PROJECTS: ProjectsGridCardData[] = [
  { id: "drill-bot", title: "Drill Bot", description: "A small rig that keeps its own drill level while it cuts, built from two motors and a tilt sensor.", track: "Hardware", status: "logging", repoUrl: REPO, approvedMinutes: 600 },
  { id: "shaftfs", title: "shaftfs", description: "A small file system in Rust that stores each file as layers, so an old version is one step up.", track: "Systems", status: "approved", repoUrl: REPO, approvedMinutes: 1710 },
  { id: "lamp-cli", title: "Lamp CLI", description: "Turn the desk lamp on, dim it and set a timer from the terminal.", track: "Tools", status: "in-review", repoUrl: REPO, approvedMinutes: 0 },
  { id: "tiny-gpu", title: "tiny-gpu", description: "Draws flat triangles on an FPGA, one scan line at a time.", track: "Compute", status: "logging", repoUrl: null, approvedMinutes: 0 },
];

export default function ProjectsScreen() {
  return (
    <PreviewShell current="/dashboard/projects">
      <ProjectsView projects={PROJECTS} total={PROJECTS.length} waitingHours={9} />
    </PreviewShell>
  );
}
