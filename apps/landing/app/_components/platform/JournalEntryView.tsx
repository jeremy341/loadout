import Link from "next/link";
import type { ReactNode } from "react";
import { JournalTape } from "@/components/effects/tape/JournalTape";
import type { PreviewEntry } from "@/lib/platform/journal-writer";
import { BackLink } from "./BackLink";
import { EntryFacts, EntryPhotos, EntryText } from "./JournalEntryCard";
import "./project-page.css";
import "./project-show.css";

// One journal entry on its own page, as plain props: the owner's page and the public one both draw it. It is drawn like a session on
// Stasis's project timeline: a line with a page mark, then one sheet of paper with who logged it and when, the title, and the text
// with the photos where the builder put them. `editHref` is the owner's way to the editor, and `arrivalEntryId` marks the owner's
// page for the tape that lands on an entry just saved.
export function JournalEntryView({
  back,
  entry,
  handle,
  edited,
  editHref,
  actions,
  arrivalEntryId,
}: Readonly<{ back: { href: string; title: string }; entry: PreviewEntry; handle: string | null; edited: boolean; editHref?: string | null; actions?: ReactNode; arrivalEntryId?: string }>) {
  return (
    <div className="pf-column pf-entry-page">
      <BackLink href={back.href}>Back to {back.title}</BackLink>
      <div className="pf-tl" data-testid="journal-entry-full">
        <span className="pf-tl-node" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M3.5 1.75h6l3 3v9.5h-9z" />
            <path d="M5.5 7h5M5.5 9.5h5M5.5 12h3" />
          </svg>
        </span>
        <article className="pf-spp-entry pf-entry-sheet pf-paper" aria-label={entry.title}>
          <header className="pf-tl-head">
            <EntryFacts entry={entry} handle={handle} edited={edited} />
            {editHref ? (
              <Link className="pf-tl-edit" href={editHref} aria-label={`Edit entry ${entry.title}`} title="Edit entry">
                <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M10.5 2.5l3 3-8 8H2.5v-3zM9 4l3 3" />
                </svg>
              </Link>
            ) : null}
            {actions}
          </header>
          <h1 className="pf-spp-entry-title">{entry.title}</h1>
          <EntryText entry={entry} />
          <EntryPhotos entry={entry} />
          {arrivalEntryId === undefined ? null : <JournalTape arrivalEntryId={arrivalEntryId} />}
        </article>
      </div>
    </div>
  );
}
