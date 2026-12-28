import Link from "next/link";
import { relativeTime } from "@/lib/platform/explore-feed";
import { mediaUrl } from "@/lib/platform/media-url";
import type { PreviewEntry } from "@/lib/platform/journal-writer";
import { JournalMarkdown } from "./JournalMarkdown";
import "./project-journal.css";
import "./project-stasis.css";
import "./journal-entry.css";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// A small letter mark in the project track colour; there is no uploaded avatar.
export function HandleMark({ handle }: Readonly<{ handle: string | null }>) {
  return (
    <span className="pf-spp-avatar" aria-hidden="true">
      {(handle ?? "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

// Who wrote the entry, the hours it logs and when, on one wrapping line.
export function EntryFacts({ entry, handle, edited = false }: Readonly<{ entry: PreviewEntry; handle: string | null; edited?: boolean }>) {
  const when = new Date(entry.dateIso);
  return (
    <span className="pf-spp-entry-head">
      <span className="pf-spp-entry-who">
        <HandleMark handle={handle} />
        {handle ? <Link href={`/dashboard/builders/${handle}`}>{handle}</Link> : <span>a builder</span>}{" "}
        <span>added to the journal</span>
      </span>{" "}
      <span className="pf-spp-hours">{entry.hoursText}</span>{" "}
      <span className="pf-spp-entry-when">
        <time dateTime={entry.dateIso}>{dateFormat.format(when)}</time>{" "}
        <span>{relativeTime(when)}</span>
        {edited ? <span> (edited)</span> : null}
      </span>
    </span>
  );
}

export function EntryText({ entry }: Readonly<{ entry: PreviewEntry }>) {
  return entry.empty ? <p className="pf-muted">Nothing written yet.</p> : <JournalMarkdown source={entry.body} className="pf-md pf-spp-entry-body" />;
}

export function EntryPhotos({ entry }: Readonly<{ entry: PreviewEntry }>) {
  if (entry.photos.length === 0) return null;
  return (
    <ul className="pf-spp-photos" data-testid="entry-photos">
      {entry.photos.map((photo) => (
        <li key={photo.id}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl(photo.id)} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
        </li>
      ))}
    </ul>
  );
}

// The writer's Preview: one entry as a visitor reads it. The entry's own page (JournalEntryView) draws the same parts from the same
// model (previewEntry in journal-writer.ts), so what you preview is what visitors get.
export function JournalEntryCard({ entry, handle, titleId }: Readonly<{ entry: PreviewEntry; handle: string | null; titleId: string }>) {
  return (
    <article className="pf-spp-entry" aria-labelledby={titleId}>
      <h3 id={titleId} className="pf-spp-entry-title">{entry.title}</h3>
      <EntryFacts entry={entry} handle={handle} />
      <EntryText entry={entry} />
      <EntryPhotos entry={entry} />
    </article>
  );
}
