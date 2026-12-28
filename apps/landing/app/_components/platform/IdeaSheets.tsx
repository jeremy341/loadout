import Link from "next/link";
import { Status } from "@/components/ui/Status";
import type { IdeaStatus } from "@/lib/platform/ideas";
import type { IdeaRow } from "@/lib/platform/ideas-data";
import { IdeaApply, IdeaVote } from "./IdeaControls";
import "./ideas.css";

// The board shows the start of an idea; its own page shows all of it. Cutting by length, not by lines, means "Read all" is there
// whenever words are left out, at any width or reading size.
const EXCERPT_MAX = 180;
const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const ideaDate = (date: Date): string => WHEN.format(date);

function excerpt(text: string): { text: string; cut: boolean } {
  const chars = Array.from(text.replace(/\s+/g, " "));
  if (chars.length <= EXCERPT_MAX) return { text: chars.join(""), cut: false };
  return { text: chars.slice(0, EXCERPT_MAX - 1).join("").trimEnd() + "…", cut: true };
}

// Who posted it, when, and where it stands.
export function IdeaByline({ handle, own, createdAt, status }: Readonly<{ handle: string | null; own: boolean; createdAt: Date; status: IdeaStatus }>) {
  return (
    <p className="pf-id-meta">
      {own ? <Link href="/dashboard/profile">you</Link> : handle ? <Link href={`/dashboard/builders/${handle}`}>{handle}</Link> : <span>a builder</span>}
      <time dateTime={createdAt.toISOString()}>{ideaDate(createdAt)}</time>
      <Status status={status} />
    </p>
  );
}

// One idea as a row: the words on the left, the votes and the way to apply on the right (under the words on a phone).
function IdeaRowItem({ idea, own }: Readonly<{ idea: IdeaRow; own: boolean }>) {
  const href = `/dashboard/ideas/${idea.id}`;
  const titleId = `idea-${idea.id}`;
  const body = excerpt(idea.body);
  return (
    <li className="pf-id-row">
      <div className="pf-id-main">
        <h2 id={titleId} className="pf-id-title pf-z-heading"><Link href={href}>{idea.title}</Link></h2>
        <IdeaByline handle={idea.authorHandle} own={own} createdAt={idea.createdAt} status={idea.status} />
        <p className="pf-id-body">{body.text}</p>
        {body.cut ? <Link className="pf-id-more" href={href} aria-describedby={titleId}>Read all</Link> : null}
      </div>
      <div className="pf-id-foot">
        <IdeaVote ideaId={idea.id} ideaTitle={idea.title} score={idea.score} up={idea.up} down={idea.down} myVote={idea.myVote} own={own} />
        {idea.status === "open" && !own ? <IdeaApply ideaId={idea.id} applied={idea.applied} /> : null}
      </div>
    </li>
  );
}

export function IdeaList({ ideas, viewerId }: Readonly<{ ideas: readonly IdeaRow[]; viewerId: string }>) {
  return (
    <ol className="pf-id-list pf-plate" aria-label="Ideas">
      {ideas.map((idea) => <IdeaRowItem key={idea.id} idea={idea} own={idea.authorId === viewerId} />)}
    </ol>
  );
}
