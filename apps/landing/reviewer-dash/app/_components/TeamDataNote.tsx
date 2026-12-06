import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { TEAM_SAMPLE_NOTE } from "@/reviewer-dash/lib/teamNote";

// The sample warning for a card or section that edits the team. One component and one sentence, so every page says the same thing.
export function TeamDataNote({ className = "" }: { className?: string }) {
  return (
    <DataNote kind="sample" className={className}>
      {TEAM_SAMPLE_NOTE}
    </DataNote>
  );
}
