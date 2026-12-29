import Link from "next/link";
import { entriesLabel, relativeTime, type FeedCard } from "@/lib/platform/explore-feed";
import { mediaUrl } from "@/lib/platform/media-url";
import { handleLabel } from "@/lib/platform/profile-view";
import { trackSlugOf } from "@/lib/platform/search-view";
import { KudosButton } from "./KudosButton";
import { Status } from "@/components/ui/Status";
import { statusKeyFor } from "@/components/ui/statuses";
import { CoverArt } from "./CoverArt";
import { projectStatusLabel } from "@/lib/platform/projects";
import { SaveButton } from "./SaveButton";
import "./explore.css";

// One public project in the Explore grid: the notebook cover (CoverArt) with the track name top left, the kudos heart top right and
// the Save star bottom right, the title, a few lines of description, then the author and, under it, the stage as a Status, "N entries"
// and the time of the newest journal entry. The whole card navigates, so the title carries a direction arrow.
//
// The title link stretches over the whole card (a ::after in explore.css), so the card is one click target. The kudos heart, the
// Save star and the author chip sit above it as their own controls: a button or a second link cannot live inside a link.
// Works on the server and in the client feed (no hooks here; the two buttons are their own client components).
export function ExploreCard({ card }: Readonly<{ card: FeedCard }>) {
  const handle = card.ownerHandle;
  const stage = statusKeyFor(card.status);
  return (
    <article className="pf-explore-card pf-paper" data-track={trackSlugOf(card.track)}>
      <div className="pf-explore-media">
        <span className="pf-explore-cover" aria-hidden="true">
          {card.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="pf-explore-photo" src={mediaUrl(card.cover.id)} alt="" width={card.cover.width} height={card.cover.height} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          ) : (
            <CoverArt track={card.track} title={card.title} initial={Array.from(card.title.trim())[0]?.toUpperCase() ?? ""} />
          )}
          <span className="pf-screen" />
        </span>
        <span className="pf-explore-kudos">
          <KudosButton projectId={card.id} title={card.title} count={card.kudos} given={card.kudosGiven} own={card.own} variant="card" />
        </span>
        <span className="pf-explore-track">
          <span className="pf-swatch" aria-hidden="true" />
          {card.track ?? "No track"}
        </span>
        <span className="pf-explore-star">
          <SaveButton projectId={card.id} saved={card.saved} title={card.title} variant="card" />
        </span>
      </div>
      <div className="pf-explore-card-body">
        {card.flagship ? <p className="pf-explore-flagship">Flagship</p> : null}
        <h3 className="pf-explore-card-title pf-z-heading">
          <Link className="pf-explore-card-link" href={`/dashboard/explore/${card.id}`}>{card.title}</Link>
          <span className="pf-explore-arrow" aria-hidden="true">&rarr;</span>
        </h3>
        <p className={card.description ? "pf-explore-card-text" : "pf-explore-card-text pf-muted"}>{card.description ?? "No description."}</p>
      </div>
      <div className="pf-explore-foot">
        {handle ? (
          <Link className="pf-explore-author" href={`/dashboard/builders/${handle}`}>
            <span className="pf-explore-avatar" aria-hidden="true">{handle.slice(0, 1).toUpperCase()}</span>
            <span className="pf-explore-author-name">{handle}</span>
          </Link>
        ) : (
          <span className="pf-explore-author pf-explore-author-plain">{handleLabel(null)}</span>
        )}
        <span className="pf-explore-activity">
          {stage ? <Status status={stage} /> : <span>{projectStatusLabel(card.status)}</span>}
          <span>{entriesLabel(card.entries)}</span>
          {card.lastAt ? (
            <time dateTime={card.lastAt} suppressHydrationWarning>{relativeTime(card.lastAt)}</time>
          ) : null}
        </span>
      </div>
    </article>
  );
}
