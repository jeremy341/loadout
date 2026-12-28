import Link from "next/link";
import { CommentForm, DeleteCommentButton } from "@/app/(platform)/dashboard/(shell)/projects/[id]/CommentForm";
import { ANON_AUTHOR, commentCountLabel } from "@/lib/platform/comments";
import type { CommentView } from "@/lib/platform/comments-data";
import { relativeTime } from "@/lib/platform/explore-feed";
import { HandleMark } from "./JournalEntryCard";
import "./project-comments.css";

// The comments of a public project as plain props: builder comments oldest first, beside the box that adds one. A comment is plain
// text and coloured by nothing: a project's reviews happen on the review desk, so nothing here scores it. The list says so when it is cut.
export function ProjectCommentsView({ projectId, viewerId, items, total, shown, idPrefix = "" }: Readonly<{ projectId: string; viewerId: string; items: CommentView[]; total: number; shown: number; idPrefix?: string }>) {
  return (
    <div className="pf-project-talk">
      <section className="pf-project-comments" aria-labelledby={`${idPrefix}comments-title`}>
        <h2 id={`${idPrefix}comments-title`} className="pf-z-heading">{commentCountLabel(total)}</h2>
        {items.length === 0 ? (
          <p className="pf-muted" data-testid="project-comments-empty">
            No builder has commented on this project yet.
          </p>
        ) : (
          <ol className="pf-project-comments-list" id={`${idPrefix}comments-list`} data-testid="project-comments">
            {items.map((comment) => {
              const own = comment.authorId === viewerId;
              return (
                <li className="pf-project-comment" key={comment.id}>
                  <div className="pf-project-comment-head">
                    <h3 className="pf-project-comment-author">
                      <HandleMark handle={comment.authorHandle} />
                      {comment.authorHandle ? (
                        <Link className="pf-meta-link" href={`/dashboard/builders/${comment.authorHandle}`}>
                          {comment.authorHandle}
                        </Link>
                      ) : (
                        <span>{ANON_AUTHOR}</span>
                      )}
                    </h3>
                    <p className="pf-project-comment-meta">
                      {own ? "You · " : ""}
                      {relativeTime(comment.createdAt)}
                    </p>
                  </div>
                  <div className="pf-project-comment-body">
                    <p>{comment.body}</p>
                    {own ? <DeleteCommentButton id={comment.id} projectId={projectId} /> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {total > shown ? <p className="pf-muted pf-box-note">Showing the newest {shown} of {total} comments.</p> : null}
      </section>
      <CommentForm projectId={projectId} />
    </div>
  );
}
