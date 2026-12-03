import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import type { ApplicationRow, IdeaDetail } from "@/lib/platform/ideas-view-data";
import { IdeaApply, IdeaDecide, IdeaStatusControl, IdeaVote } from "./IdeaControls";
import { IdeaByline, ideaDate } from "./IdeaSheets";
import "./ideas.css";

const APPLICATION_LABEL: Record<ApplicationRow["status"], string> = { pending: "Waiting", accepted: "Accepted", declined: "Declined" };

// One idea: the full text and the votes, then the applications (its author) or the way to apply (everyone else).
export function IdeaPageView({ idea, own, applications }: Readonly<{ idea: IdeaDetail; own: boolean; applications: readonly ApplicationRow[] }>) {
  return (
    <div className="pf-id pf-id-detail">
      <Link className="pf-back pf-id-back" href="/dashboard/ideas">
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Back to Ideas
      </Link>
      <PageHeader title={idea.title} />
      <IdeaByline handle={idea.authorHandle} own={own} createdAt={idea.createdAt} status={idea.status} />

      <div className="pf-id-text pf-paper">
        <p className="pf-id-full">{idea.body}</p>
        <IdeaVote ideaId={idea.id} ideaTitle={idea.title} score={idea.score} up={idea.up} down={idea.down} myVote={idea.myVote} own={own} />
      </div>

      {own ? (
        <section className="pf-id-sec pf-paper" aria-labelledby="pf-id-apps">
          <h2 id="pf-id-apps" className="pf-z-heading">Applications</h2>
          {applications.length === 0 ? (
            <p className="pf-id-note">No one has applied yet.</p>
          ) : (
            <ul className="pf-id-apps">
              {applications.map((application) => (
                <li key={application.id}>
                  <p className="pf-id-meta">
                    {application.handle ? <Link href={`/dashboard/builders/${application.handle}`}>{application.handle}</Link> : <span>a builder</span>}
                    <time dateTime={application.createdAt.toISOString()}>{ideaDate(application.createdAt)}</time>
                    <span>{APPLICATION_LABEL[application.status]}</span>
                  </p>
                  <p className="pf-id-full">{application.message}</p>
                  {application.status === "pending" && idea.status === "open" ? <IdeaDecide ideaId={idea.id} applicationId={application.id} /> : null}
                </li>
              ))}
            </ul>
          )}
          <IdeaStatusControl ideaId={idea.id} status={idea.status} />
        </section>
      ) : idea.status === "open" ? (
        <IdeaApply ideaId={idea.id} applied={idea.applied} primary />
      ) : (
        <p className="pf-id-note">{idea.status === "taken" ? "The author accepted a builder for this idea." : "The author closed this idea."}{idea.applied ? " You applied to it." : ""}</p>
      )}
    </div>
  );
}
