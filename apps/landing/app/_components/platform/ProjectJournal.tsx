import Link from "next/link";
import { Callout } from "@/components/ui/Callout";
import { JournalCard } from "./JournalCard";
import { JournalRail } from "./JournalRail";
import type { JournalRow } from "@/lib/platform/journal-data";
import { formatHours } from "@/lib/platform/journal";
import { journalLockedText } from "@/lib/platform/project-status";
import type { MediaPhoto } from "@/lib/platform/media-data";

// The owner's journal on the project page: one card per entry, each leading to the entry's own page, where it is read, edited and
// deleted. The first tile writes a new one while the journal is open.
export function ProjectJournal({
  projectId,
  entries,
  totalHours,
  open,
  photos = {},
  rejected = false,
}: Readonly<{ projectId: string; entries: JournalRow[]; totalHours: number; open: boolean; photos?: Record<string, MediaPhoto[]>; rejected?: boolean }>) {
  const base = `/dashboard/projects/${projectId}/journal`;
  return (
    <div className="pf-journal" id="journal">
      {!open ? <Callout tone="info" title="Journal locked">{journalLockedText(rejected)}</Callout> : null}
      {entries.length === 0 && !open ? <p className="pf-op-muted">No journal entries.</p> : null}
      <JournalRail
        head={
          <>
            <h2 className="pf-z-heading">Journal</h2>
            <p className="pf-journal-total" data-testid="journal-total">
              {entries.length} {entries.length === 1 ? "entry" : "entries"}, {formatHours(totalHours)} logged
            </p>
          </>
        }
      >
        {/* The tile for a new entry leads the row, then the entries, newest first: the oldest is at the far right. */}
        {open ? (
          <li>
            <Link className="pf-jc-add pf-slot" href={`${base}/new`}>+ Log a session</Link>
          </li>
        ) : null}
        {entries.map((entry) => (
          <JournalCard key={entry.id} entry={entry} href={`${base}/${entry.id}`} photos={photos[entry.id]} />
        ))}
      </JournalRail>
    </div>
  );
}
