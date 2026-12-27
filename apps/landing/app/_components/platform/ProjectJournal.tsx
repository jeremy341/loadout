import Link from "next/link";
import { Callout } from "@/components/ui/Callout";
import { JournalRail } from "./JournalRail";
import type { JournalRow } from "@/lib/platform/journal-data";
import { formatHours } from "@/lib/platform/journal";
import { previewEntry } from "@/lib/platform/journal-writer";
import { journalLockedText } from "@/lib/platform/project-status";
import { mediaUrl } from "@/lib/platform/media-url";
import type { MediaPhoto } from "@/lib/platform/media-data";

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// The first words of an entry without its Markdown marks; the card cuts it to three lines.
const excerpt = (body: string): string => body.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#>*_`~]+/g, "").replace(/\s+/g, " ").trim().slice(0, 240);

// The owner's journal on the project page: one card per entry, each leading to the entry's own page, where it is read, edited and
// deleted. The last tile writes a new one while the journal is open.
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
            <Link className="pf-jc-add" href={`${base}/new`}>+ Log a session</Link>
          </li>
        ) : null}
        {entries.map((entry) => {
          const shown = previewEntry({ title: entry.title, body: entry.body, hours: entry.hours, date: entry.createdAt, photos: photos[entry.id] ?? [] });
          const photo = shown.photos[0];
          return (
            <li key={entry.id} data-testid="journal-entry">
              <Link className="pf-jc pf-paper" href={`${base}/${entry.id}`}>
                <span className="pf-jc-photo">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {photo ? <img src={mediaUrl(photo.id)} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : <span>No photo</span>}
                </span>
                <span className="pf-jc-meta">
                  <time dateTime={shown.dateIso}>{dayFormat.format(new Date(shown.dateIso))}</time>
                  <span className="pf-jc-hours">{entry.hours} H</span>
                </span>
                <h3 className="pf-jc-title">{entry.title}</h3>
                <span className="pf-jc-text">{excerpt(entry.body) || "Nothing written yet."}</span>
              </Link>
            </li>
          );
        })}
      </JournalRail>
    </div>
  );
}
