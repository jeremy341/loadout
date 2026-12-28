import { ExpeditionsView } from "@/app/_components/platform/expeditions/ExpeditionsView";
import { SAMPLE_PROGRESS } from "@/lib/platform/expeditions";
import { PreviewShell } from "./shell";

// The proposed expeditions with the sample progress, one of them on a made-up project.
export default function ExpeditionsScreen() {
  return (
    <PreviewShell current="/dashboard/shop/expeditions">
      <ExpeditionsView progress={SAMPLE_PROGRESS} active={[{ id: "sample", expeditionId: "first-circuit", projectId: "drill-bot", projectTitle: "Drill Bot", approvedMinutes: 120 }]} />
    </PreviewShell>
  );
}
