import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { EmptyState } from "@/components/ui/EmptyState";
import type { JournalRow } from "@/lib/platform/journal-data";
import { formatHours } from "@/lib/platform/journal";
import type { MediaPhoto } from "@/lib/platform/media-data";
import { ProjectTimeline } from "./ProjectTimeline";
import "./project-journal.css";

export const JOURNAL_LOCKED_TEXT = "This project is submitted, so its journal is locked. It opens again if a reviewer asks for changes.";

// The owner page supplies the titled Journal Panel and puts the activity grid beside it. This component keeps the total, note,
// locked state, empty state and titled timeline. The journal is optional, as in Pixl, so there is no "journal due" state. Hours are reported, never approved; entry bodies use safe Markdown.
export function ProjectJournal({
  projectId,
  entries,
  totalHours,
  open,
  handle,
  startedAt,
  photos = {},
}: Readonly<{ photos?: Record<string, MediaPhoto[]>; projectId: string; entries: JournalRow[]; totalHours: number; open: boolean; handle: string | null; startedAt: Date }>) {
  return (
    <div className="pf-journal" id="journal">
      <p className="pf-journal-total" data-testid="journal-total">
        {entries.length} {entries.length === 1 ? "entry" : "entries"}, {formatHours(totalHours)} logged
      </p>
      <p className="pf-op-note">Hours here are the ones you report. A reviewer approves them later, and only approved hours earn Ore.</p>
      {!open ? <Callout tone="info" title="Journal locked">{JOURNAL_LOCKED_TEXT}</Callout> : null}
      {entries.length === 0 ? (
        <EmptyState action={open ? <Button href={`/dashboard/projects/${projectId}/journal/new`}>Write the first entry</Button> : undefined}>
          {open ? "No journal entries yet. A journal is optional: write one whenever you want to show your progress." : "No journal entries."}
        </EmptyState>
      ) : null}
      <ProjectTimeline projectId={projectId} entries={entries} handle={handle} startedAt={startedAt} owner open={open} photos={photos} panelTitle="Timeline" panelHeadingLevel="h3" />
    </div>
  );
}
