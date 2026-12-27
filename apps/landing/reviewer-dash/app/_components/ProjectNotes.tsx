/* eslint-disable @next/next/no-img-element */
import { Card, CardHeader, EmptyState, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import type { ProjectNoteRow } from "@/reviewer-dash/lib/db";
import NoteForm from "./NoteForm";
import NoteBody from "./NoteBody";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { isRealReviewId as isRealId } from "@/reviewer-dash/lib/reviewerSamples";
import { NOTE_IMAGE_MAX_BYTES, uploadsEnabled } from "@/lib/platform/uploads";
import { isAllowedImageSrc, isSafeUrl } from "@/reviewer-dash/lib/safeUrl";

// One steady fill per author, so a thread between a few reviewers is easy to follow at a glance. The initial in the circle is what
// tells people apart; the fill is a second cue.
const AUTHOR_STYLES = [
  { background: "var(--primary)", color: "var(--on-primary)" },
  { background: "var(--surface-active)", color: "var(--text)" },
  { background: "var(--secondary)", color: "var(--surface)" },
];

function authorStyle(author: string) {
  let hash = 0;
  for (const ch of author) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AUTHOR_STYLES[hash % AUTHOR_STYLES.length];
}

// Free-form internal notes any reviewer can leave on a project. Not tied to a
// verdict, just context for whoever looks at this project next. Shared between
// the project detail page and the review page, since reviewers work from both.
// Shown as a chat thread: oldest first, with the box to add one at the bottom.
export function ProjectNotes({
  projectId,
  notes,
  viewerId,
  className = "",
}: {
  projectId: number;
  notes: ProjectNoteRow[];
  /** The signed-in reviewer: their own notes can be edited. */
  viewerId: string;
  className?: string;
}) {
  const thread = [...notes].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

  return (
    <div className={className}>
      <Card>
        <CardHeader title="Reviewer notes" icon="message" count={notes.length} />
        {thread.length === 0 ? (
          <EmptyState title="No notes yet" icon="message">
            Leave one for whoever looks at this project next.
          </EmptyState>
        ) : (
          <ol className="hc-chat">
            {thread.map((n) => (
              <li key={n.id} className="hc-chat-message">
                <span className="hc-chat-avatar" style={authorStyle(n.author)} aria-hidden>
                  {(staffName(n.author).trim()[0] ?? "?").toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="hc-chat-meta">
                    <span className="font-bold">{staffName(n.author)}</span> <span>{formatDateTime(n.created_at)}</span>
                    {n.edited_at && <span title={formatDateTime(n.edited_at)}> · edited</span>}
                  </p>
                  <div className="hc-chat-bubble">
                    <NoteBody projectId={projectId} noteKey={n.note_key} body={n.body} editable={!!n.note_key && n.author_id === viewerId} />
                    {isSafeUrl(n.image_url) && (
                      <a href={n.image_url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="mt-2 block">
                        {isAllowedImageSrc(n.image_url) && (
                          <img src={n.image_url} alt="" referrerPolicy="no-referrer" className="max-h-48 rounded object-cover" />
                        )}
                      </a>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
        {/* A screenshot is kept for a real ship, when uploads are on. */}
        <NoteForm projectId={projectId} imageMaxBytes={isRealId(projectId) && uploadsEnabled() ? NOTE_IMAGE_MAX_BYTES : null} />
      </Card>
    </div>
  );
}
