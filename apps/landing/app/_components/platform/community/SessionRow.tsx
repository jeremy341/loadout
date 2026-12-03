import Link from "next/link";
import { COMMUNITY_HOME, type Session } from "@/lib/platform/community";

export function sessionMeta(session: Session): string {
  if (session.status === "upcoming") return "Date to be announced";
  return `${session.showcases.length} ${session.showcases.length === 1 ? "showcase" : "showcases"}`;
}

// One sample session. `level` is the heading level of its title, so the title sits one step under the list's own heading.
export function SessionRow({ session, level = 3 }: Readonly<{ session: Session; level?: 3 | 4 }>) {
  const Heading = level === 4 ? "h4" : "h3";
  return (
    <li className="cm-session pf-paper">
      <span className="cm-session-no">
        Session <span className="pf-z-step">{session.number}</span>
      </span>
      <div className="cm-session-main">
        <Heading className="pf-z-heading">
          <Link href={`${COMMUNITY_HOME}/show-and-tell/${session.id}`}>{session.title}</Link>
        </Heading>
        <p>{session.summary}</p>
      </div>
      <span className="cm-session-meta">{sessionMeta(session)}</span>
    </li>
  );
}
