import { DeleteJournalEntry } from "@/app/_components/platform/DeleteJournalEntry";
import { JournalEntryView } from "@/app/_components/platform/JournalEntryView";
import { Button } from "@/components/ui/Button";
import { previewEntry } from "@/lib/platform/journal-writer";
import { LONG_ENTRY, PHOTOS } from "./drill-bot";
import { PreviewShell } from "./shell";

const base = "/dashboard/projects/drill-bot";

export default function JournalEntryScreen() {
  return (
    <PreviewShell current="/dashboard/projects">
      <JournalEntryView
        back={{ href: base, title: "Drill Bot" }}
        entry={previewEntry({ ...LONG_ENTRY, date: LONG_ENTRY.createdAt, photos: PHOTOS[LONG_ENTRY.id] ?? [] })}
        handle="drillbit"
        edited
        actions={
          <div className="pf-spp-entry-actions">
            <Button href={`${base}/journal/${LONG_ENTRY.id}/edit`} aria-label={`Edit entry ${LONG_ENTRY.title}`}>Edit</Button>
            <DeleteJournalEntry id={LONG_ENTRY.id} title={LONG_ENTRY.title} after={base} />
          </div>
        }
      />
    </PreviewShell>
  );
}
