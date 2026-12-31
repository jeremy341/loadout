import { JournalEntryView } from "@/app/_components/platform/JournalEntryView";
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
        editHref={`${base}/journal/${LONG_ENTRY.id}/edit`}
      />
    </PreviewShell>
  );
}
