/* eslint-disable @next/next/no-img-element */
import { addProjectNote } from "@/reviewer-dash/app/actions";
import { ActionButton, Card, CardHeader, EmptyState, Field, Textarea, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import type { ProjectNoteRow } from "@/reviewer-dash/lib/db";
import NoteImageInput from "./NoteImageInput";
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
  className = "",
}: {
  projectId: number;
  notes: ProjectNoteRow[];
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
                  </p>
                  <div className="hc-chat-bubble">
                    <p className="whitespace-pre-wrap break-words">{n.body}</p>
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
        <form action={addProjectNote} className="mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-4">
          <input type="hidden" name="projectId" value={projectId} />
          <Textarea
            name="body"
            required
            maxLength={2000}
            rows={2}
            placeholder="Leave a note for whoever looks at this project next..."
          />
          <div className="flex flex-wrap items-end justify-between gap-3">
            {/* A screenshot is kept for a real ship, when uploads are on. */}
            {isRealId(projectId) && uploadsEnabled() ? (
              <Field label="Screenshot" hint="Optional. PNG, JPEG or WebP, up to 3 MB.">
                <NoteImageInput maxBytes={NOTE_IMAGE_MAX_BYTES} />
              </Field>
            ) : <span />}
            <ActionButton size="sm" icon="send" pendingLabel="Adding...">
              Add note
            </ActionButton>
          </div>
        </form>
      </Card>
    </div>
  );
}
