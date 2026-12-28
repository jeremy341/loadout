import type { ReactNode } from "react";
import Link from "next/link";
import { Callout } from "@/components/ui/Callout";
import { PageHeader } from "@/components/ui/PageHeader";
import { relativeTime } from "@/lib/platform/explore-feed";
import type { JournalRow } from "@/lib/platform/journal-data";
import type { MediaPhoto } from "@/lib/platform/media-data";
import { handleLabel, summariseHandles } from "@/lib/platform/profile-view";
import type { Hours } from "@/lib/platform/progress";
import { visitorNotice } from "@/lib/platform/project-page";
import { trackSlugOf } from "@/lib/platform/search-view";
import { BackLink } from "./BackLink";
import { JournalCard } from "./JournalCard";
import { HandleMark } from "./JournalEntryCard";
import { JournalRail } from "./JournalRail";
import { KudosButton } from "./KudosButton";
import { ProjectCover } from "./ProjectCover";
import { SaveButton, SavedStatus } from "./SaveButton";
import "./project-stasis.css";
import "./project-show.css";
import "./public-project.css";

const JOURNAL_SHOWN = 50;
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export type PublicProjectViewProps = Readonly<{
  project: { id: string; title: string; description: string | null; track: string | null; status: string; repoUrl: string | null; demoUrl: string | null; createdAt: Date; handle: string | null };
  // The viewer built it, so kudos are a plain count.
  own: boolean;
  hours: Hours;
  cover: { id: string; width: number; height: number } | null;
  kudos: { count: number; given: boolean };
  saved: boolean;
  journal: JournalRow[];
  photos: Record<string, MediaPhoto[]>;
  // The tools this project equips, and who has equipped it (confirmed uses only).
  tools: { id: string; note: string; tool: { id: string; title: string; ownerHandle: string | null } }[];
  users: { id: string; handle: string | null }[];
  // Inside a collaborator's page: no back link, and the title is a second level heading.
  embedded?: boolean;
  comments: ReactNode;
}>;

// The public project page as plain props, laid out like the owner's: the header, the cover beside the facts, links and tools, the
// journal as cards that open each entry, then the comments. Only the cover is a sheet of paper. A project that is not approved
// carries a plain notice instead of a status tag.
export function PublicProjectView({ project, own, hours, cover, kudos, saved, journal, photos, tools, users, embedded = false, comments }: PublicProjectViewProps) {
  const trackSlug = trackSlugOf(project.track);
  const notice = visitorNotice(project.status);
  const { handle } = project;
  const pre = embedded ? "vv-" : "";

  const byline = (
    <span className="pf-spp-by">
      <span className="pf-spp-who">
        <HandleMark handle={handle} />
        {handle ? <Link className="pf-meta-link" href={`/dashboard/builders/${handle}`}>{handle}</Link> : <span>{handleLabel(null)}</span>}
      </span>
      {project.track ? (
        <span className="pf-spp-tag">
          <span className="pf-swatch" aria-hidden="true" />
          {project.track}
        </span>
      ) : null}
      <span>Started {relativeTime(project.createdAt)}</span>
    </span>
  );
  const actions = (
    <div className="pf-spp-tools">
      <KudosButton projectId={project.id} title={project.title} count={kudos.count} given={kudos.given} own={own} variant="button" />
      <SaveButton projectId={project.id} saved={saved} title={project.title} variant="button" />
      <SavedStatus />
    </div>
  );

  return (
    <div className="pf-spp" data-track={trackSlug}>
      {embedded ? (
        <header className="pf-head ui-page-header pf-spp-head">
          <div className="ui-page-header-row">
            <h2 className="pf-z-title" data-long={project.title.length > 40 ? "true" : undefined}>{project.title}</h2>
            <div className="ui-page-header-action">{actions}</div>
          </div>
          <p className="pf-lead">{byline}</p>
        </header>
      ) : (
        <>
          <BackLink href="/dashboard/explore">Back to Explore</BackLink>
          <PageHeader className="pf-spp-head" title={project.title} lead={byline} action={actions} />
        </>
      )}
      {notice ? (
        <div role="note" data-testid="project-notice">
          <Callout>{notice}</Callout>
        </div>
      ) : null}

      <div className="pf-show-top">
        <div className="pf-spp-cover pf-paper">
          <ProjectCover status={project.status} track={project.track} hours={hours} large depth={false} badges={false} cover={cover} title={project.title} />
        </div>
        <div className="pf-show-side">
          <p className={project.description ? "pf-spp-desc" : "pf-spp-desc pf-muted"}>{project.description ?? "No description yet."}</p>
          <section aria-labelledby={`${pre}spp-facts`}>
            <h2 id={`${pre}spp-facts`} className="pf-sr">Project facts</h2>
            <dl className="pf-spp-facts pf-show-facts pf-plate">
              <div>
                <dt>Approved hours</dt>
                <dd className="pf-z-figure" data-size="md">{hours.approved} H</dd>
              </div>
              <div>
                <dt>Pending hours</dt>
                <dd className="pf-z-figure" data-size="md">{hours.pending} H</dd>
              </div>
              <div>
                <dt>Hackatime</dt>
                <dd className="pf-spp-fact-text">Not connected</dd>
              </div>
            </dl>
          </section>
          {project.repoUrl || project.demoUrl ? (
            <section aria-labelledby={`${pre}spp-links`}>
              <h2 id={`${pre}spp-links`} className="pf-spp-label">Links</h2>
              <div className="pf-spp-links">
                {project.repoUrl ? <ExternalLink label="Source" url={project.repoUrl} /> : null}
                {project.demoUrl ? <ExternalLink label="Demo" url={project.demoUrl} /> : null}
              </div>
            </section>
          ) : null}
          <ProjectTools pre={pre} tools={tools} users={users} />
        </div>
      </div>

      <section className="pf-spp-journal" aria-labelledby={`${pre}spp-journal`}>
        {journal.length === 0 ? (
          <>
            <h2 id={`${pre}spp-journal`} className="pf-z-heading">Journal</h2>
            <p className="pf-muted" data-testid="project-journal-empty">No journal entries on this project yet.</p>
          </>
        ) : (
          <JournalRail
            head={
              <>
                <h2 id={`${pre}spp-journal`} className="pf-z-heading">Journal</h2>
                <p className="pf-journal-total">{journal.length} {journal.length === 1 ? "entry" : "entries"}</p>
              </>
            }
          >
            {journal.slice(0, JOURNAL_SHOWN).map((entry) => (
              <JournalCard key={entry.id} entry={entry} href={`/dashboard/explore/${project.id}/journal/${entry.id}`} photos={photos[entry.id]} />
            ))}
          </JournalRail>
        )}
        <p className="pf-spp-started" data-testid="project-started">
          {handle ?? "A builder"} started this project on <time dateTime={project.createdAt.toISOString()}>{dateFormat.format(project.createdAt)}</time>.
          {journal.length > JOURNAL_SHOWN ? ` Showing the newest ${JOURNAL_SHOWN} of ${journal.length} entries.` : null}
        </p>
      </section>

      {comments}
    </div>
  );
}

function ProjectTools({ pre, tools, users }: Readonly<{ pre: string } & Pick<PublicProjectViewProps, "tools" | "users">>) {
  const { shown, more } = summariseHandles(users);
  return (
    <section aria-labelledby={`${pre}spp-tools`}>
      <h2 id={`${pre}spp-tools`} className="pf-spp-label">Toolbelt</h2>
      {tools.length === 0 ? <p className="pf-muted" data-testid="project-tools-empty">No tools listed yet.</p> : (
        <ul className="pf-spp-toollist" data-testid="project-tools">
          {tools.map(({ id, note, tool }) => (
            <li key={id}>
              <Link href={`/dashboard/explore/${tool.id}`}>{tool.title}</Link>{" "}
              <span className="pf-muted">
                by {tool.ownerHandle ? <Link href={`/dashboard/builders/${tool.ownerHandle}`}>{tool.ownerHandle}</Link> : handleLabel(null)}
              </span>
              <p>{note}</p>
            </li>
          ))}
        </ul>
      )}
      {users.length > 0 ? (
        <p className="pf-spp-users" data-testid="project-used-by">
          <span className="pf-muted">Used by</span>
          {shown.map((use) => (use.handle ? <Link key={use.id} href={`/dashboard/builders/${use.handle}`}>{use.handle}</Link> : <span key={use.id} className="pf-muted">a builder</span>))}
          {more > 0 ? <span className="pf-muted">and {more} more</span> : null}
        </p>
      ) : null}
    </section>
  );
}

// Only an https address becomes a link; anything else is shown as plain text. The label is the link text and the host and path
// follow it, so the destination is always visible.
function ExternalLink({ label, url }: Readonly<{ label: string; url: string }>) {
  let shown = url;
  let safe = false;
  try {
    const parsed = new URL(url);
    safe = parsed.protocol === "https:";
    shown = `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    safe = false;
  }
  return safe ? (
    <a className="pf-spp-link" href={url} target="_blank" rel="noopener noreferrer">
      <span>{label}</span>
      <span className="pf-spp-link-host">{shown}</span>
    </a>
  ) : (
    <span className="pf-spp-link pf-spp-link-plain">
      <span>{label}</span> <span className="pf-spp-link-host">{shown}</span>
    </span>
  );
}
