import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { TEAM_SAMPLE_NOTE } from "@/reviewer-dash/lib/teamNote";
import { sampleStaffEnabled } from "@/reviewer-dash/lib/sample/role-grants";

// The sample warning for a card or section that edits the team. One component and one sentence, so every page says the same thing.
// Only a server that keeps a sample roster says so: in production these pages show and change real records.
export function TeamDataNote({ className = "" }: { className?: string }) {
  if (!sampleStaffEnabled()) return null;
  return (
    <DataNote kind="sample" className={className}>
      {TEAM_SAMPLE_NOTE}
    </DataNote>
  );
}
