import Link from "next/link";
import { CommentForm, DeleteCommentButton } from "@/app/(platform)/dashboard/(shell)/projects/[id]/CommentForm";
import { HandleMark } from "@/app/_components/platform/JournalEntryCard";
import { ANON_AUTHOR, commentCountLabel } from "@/lib/platform/comments";
import { listProjectComments } from "@/lib/platform/comments-data";
import { relativeTime } from "@/lib/platform/explore-feed";
import "@/app/_components/platform/project-comments.css";

// The comment section of a public project: the list of builder comments (the writer's handle and when they wrote it),
// a reply box for the signed-in builder, and a Remove press for one's own words. A comment is plain text, kept under
// COMMENTS_SHOWN on a page (the list says so when it cuts) and coloured by nothing: a project's reviews happen on the
// review desk, not here, so a comment says what it says and nothing scores it.
export async function ProjectComments({ projectId, viewerId, idPrefix = "" }: Readonly<{ projectId: string; viewerId: string; idPrefix?: string }>) {
  const { items, total, shown } = await listProjectComments(projectId, viewerId);

  return (
    <>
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
    </>
  );
}
