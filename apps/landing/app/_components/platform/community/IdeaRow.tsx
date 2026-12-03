import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Status } from "@/components/ui/Status";
import { statusKeyFor } from "@/components/ui/statuses";
import { COMMUNITY_HOME, type Idea } from "@/lib/platform/community";

export function IdeaStatusTag({ status }: { status: Idea["status"] }) {
  const key = statusKeyFor(status);
  return key ? <Status status={key} /> : <span>{status}</span>;
}

// Voting does not exist yet, so the button is shown and disabled; the page says when it opens.
export function UpvoteButton({ title }: { title: string }) {
  return (
    <Button variant="ghost" className="cm-upvote" disabled aria-label={`Upvote: ${title}`}>
      Upvote
    </Button>
  );
}

export function IdeaRow({ idea, level = 3 }: { idea: Idea; level?: 2 | 3 }) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <li className="cm-idea pf-paper">
      <div className="cm-vote">
        <span className="cm-vote-n pf-z-figure">{idea.votes}</span>
        <span className="cm-vote-l">{idea.votes === 1 ? "vote" : "votes"}</span>
        <UpvoteButton title={idea.title} />
      </div>
      <div className="cm-idea-main">
        <Heading className="pf-z-heading">
          <Link href={`${COMMUNITY_HOME}/ideas/${idea.id}`}>{idea.title}</Link>
        </Heading>
        <p className="cm-idea-summary">{idea.summary}</p>
        <p className="cm-meta">
          <IdeaStatusTag status={idea.status} />
          <span>by {idea.handle}</span>
        </p>
      </div>
    </li>
  );
}
