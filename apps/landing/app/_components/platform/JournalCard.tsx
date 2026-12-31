import Link from "next/link";
import { previewEntry } from "@/lib/platform/journal-writer";
import type { JournalRow } from "@/lib/platform/journal-data";
import { mediaUrl } from "@/lib/platform/media-url";
import type { MediaPhoto } from "@/lib/platform/media-data";
import "./journal-cards.css";

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// The first words of an entry without its Markdown marks; the card cuts it to three lines.
const excerpt = (body: string): string => body.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#>*_`~]+/g, "").replace(/\s+/g, " ").trim().slice(0, 240);

// One journal entry as a card in a JournalRail, leading to the entry's own page. The owner's journal and the public project page
// both use it, each with its own address.
export function JournalCard({ entry, href, photos = [] }: Readonly<{ entry: JournalRow; href: string; photos?: MediaPhoto[] }>) {
  const shown = previewEntry({ title: entry.title, body: entry.body, hours: entry.hours, date: entry.createdAt, photos });
  const photo = shown.photos[0];
  return (
    <li data-testid="journal-entry">
      <Link className="pf-jc pf-plate pf-plate-open" href={href}>
        <span className="pf-jc-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo ? <img src={mediaUrl(photo.id)} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : <span className="pf-jc-none">No photo</span>}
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
}
