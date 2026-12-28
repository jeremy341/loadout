import { ExpeditionView } from "@/app/_components/platform/expeditions/ExpeditionView";
import { missionById, SAMPLE_PROGRESS } from "@/lib/platform/expeditions";
import { PreviewShell } from "./shell";

// One proposed expedition with two made-up projects that could take it.
export default function ExpeditionScreen() {
  return (
    <PreviewShell current="/dashboard/shop/expeditions">
      <ExpeditionView
        mission={missionById("first-circuit")!}
        progress={SAMPLE_PROGRESS}
        canWrite={false}
        choices={[
          { id: "drill-bot", title: "Drill Bot", reason: "" },
          { id: "desk-scale", title: "Desk Scale", reason: "" },
        ]}
      />
    </PreviewShell>
  );
}
