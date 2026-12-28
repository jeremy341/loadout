import type { ReactNode } from "react";
import { JournalTape } from "@/components/effects/tape/JournalTape";
import { PageHeader } from "@/components/ui/PageHeader";
import type { PreviewEntry } from "@/lib/platform/journal-writer";
import { BackLink } from "./BackLink";
import { EntryFacts, EntryPhotos, EntryText } from "./JournalEntryCard";
import "./project-page.css";
import "./project-show.css";

// One journal entry on its own page, as plain props: the owner's page and the public one both draw it. The entry is the one sheet of
// paper; its photos stand beside the text on a wide screen. `actions` is what the owner can do with it, and `arrivalEntryId` marks
// the owner's page for the tape that lands on an entry just saved.
export function JournalEntryView({
  back,
  entry,
  handle,
  edited,
  actions,
  arrivalEntryId,
}: Readonly<{ back: { href: string; title: string }; entry: PreviewEntry; handle: string | null; edited: boolean; actions?: ReactNode; arrivalEntryId?: string }>) {
  return (
    <div className="pf-column pf-entry-page" data-photos={entry.photos.length > 0 ? "true" : undefined}>
      <BackLink href={back.href}>Back to {back.title}</BackLink>
      <div className="pf-entry" data-testid="journal-entry-full">
        <PageHeader title={entry.title} lead={<EntryFacts entry={entry} handle={handle} edited={edited} />} action={actions} />
        <article className="pf-spp-entry pf-entry-sheet pf-paper" aria-label={entry.title}>
          <EntryText entry={entry} />
          <EntryPhotos entry={entry} />
          {arrivalEntryId === undefined ? null : <JournalTape arrivalEntryId={arrivalEntryId} />}
        </article>
      </div>
    </div>
  );
}
