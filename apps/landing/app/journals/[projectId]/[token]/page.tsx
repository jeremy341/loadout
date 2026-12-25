import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { JournalMarkdown } from "@/app/_components/platform/JournalMarkdown";
import { FocusFrame } from "@/components/shell/FocusFrame";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { sharedPhotoPath } from "@/lib/platform/journal-share";
import { readSharedJournal, shareReadAllowed } from "@/lib/platform/journal-share-data";
import "@/app/_components/platform/project-journal.css";
import "@/app/_components/platform/project-stasis.css";
import "./shared-journal.css";

// One project's journal for someone with no account (brief .ulpi/design/shared-journal.md). The token is the whole permission;
// nothing here reads a session, and it links nowhere into the platform. next.config.ts adds no-referrer, noindex and no-store.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Project journal - LOADOUT",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const hoursText = (value: number): string => `${Math.round(value * 100) / 100} h`;

export default async function SharedJournalPage({ params }: { params: Promise<{ projectId: string; token: string }> }) {
  const { projectId, token } = await params;
  if (!(await shareReadAllowed("page", await headers()))) notFound();
  const journal = await readSharedJournal(projectId, token);
  if (!journal) notFound();

  return (
    <FocusFrame>
      <div className="pf-shared-journal">
        <PageHeader title={journal.title} lead="Journal entries only, read-only, shared as evidence of hours worked." />
        {journal.entries.length === 0 ? <p className="pf-muted">No journal entries yet.</p> : null}
        {journal.entries.map((entry) => (
          <article key={entry.id}>
            <Panel title={entry.title}>
              <p className="pf-shared-journal-meta">
                <time dateTime={entry.createdAt.toISOString()}>{dateFormat.format(entry.createdAt)}</time>
                {entry.editedAt ? <span>edited {dateFormat.format(entry.editedAt)}</span> : null}
                {entry.contributor ? <span>{entry.contributor}</span> : null}
                <span>{hoursText(entry.hours)} logged</span>
                {entry.creditedHours === null ? null : <span>{hoursText(entry.creditedHours)} credited</span>}
              </p>
              {/* Outside images are shown as links, so reading a journal never calls another site. */}
              <JournalMarkdown source={entry.body} images={false} />
              {entry.photos.length > 0 ? (
                <ul className="pf-spp-photos">
                  {entry.photos.map((photo) => (
                    <li key={photo.id}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={sharedPhotoPath(projectId, token, photo.id)} alt={photo.alt} width={photo.width} height={photo.height} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                    </li>
                  ))}
                </ul>
              ) : null}
            </Panel>
          </article>
        ))}
      </div>
    </FocusFrame>
  );
}
