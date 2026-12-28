import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import type { IdeaRow } from "@/lib/platform/ideas-data";
import { IDEA_STATUSES, type IdeaSort, type IdeaStatus } from "@/lib/platform/ideas";
import { EXPLORE_TABS } from "@/lib/platform/nav";
import { IdeaComposer } from "./IdeaControls";
import { IdeaSearch } from "./IdeaSearch";
import { IdeaList } from "./IdeaSheets";
import { boardHref } from "./idea-href";
import "./filter-rows.css";
import "./projects-list.css";
import "./ideas.css";

const STATUS_LABEL: Record<IdeaStatus, string> = { open: "Open", taken: "Taken", closed: "Closed" };
const STATUS_EMPTY: Record<IdeaStatus, string> = {
  open: "Share one and other builders can vote on it or offer to help.",
  taken: "An idea is marked Taken when its author accepts an application.",
  closed: "Authors close an idea when they stop looking for help.",
};

type BoardProps = Readonly<{
  ideas: readonly IdeaRow[];
  viewerId: string;
  openCount: number;
  status: IdeaStatus;
  sort: IdeaSort;
  query: string;
}>;

// Nothing to list: a search that matched nothing, or an empty list. Sharing the first idea is the button in the page header.
function NoResults({ status, query }: Readonly<{ status: IdeaStatus; query: string }>) {
  const clear = <Button href="/dashboard/ideas" variant="secondary">Clear search and filters</Button>;
  if (query) {
    return (
      <EmptyState className="pf-empty-wide" title="No ideas match" action={clear}>
        {`No idea title or description matches “${query}”.`}
      </EmptyState>
    );
  }
  return (
    <EmptyState className="pf-empty-wide" title={status === "open" ? "No open ideas yet" : `No ${STATUS_LABEL[status].toLowerCase()} ideas`} action={status === "open" ? undefined : clear}>
      {STATUS_EMPTY[status]}
    </EmptyState>
  );
}

// The Ideas board as plain props: the page loads the ideas, this draws them. Search and sort show once there is something to find.
export function IdeaBoard({ ideas, viewerId, openCount, status, sort, query }: BoardProps) {
  const canBrowse = ideas.length > 0 || query !== "";

  return (
    <div className="pf-id">
      <PageHeader title="Ideas" lead="Post what you want to build. Vote, or offer to help." action={<IdeaComposer openCount={openCount} />} />

      <div className="pf-rows">
        <div className="pf-find-bar">
          <Tabs className="pf-section-tabs" label="Explore sections" items={EXPLORE_TABS.map((tab) => ({ key: tab.href, label: tab.label, href: tab.href }))} value="/dashboard/ideas" />
          {canBrowse ? <IdeaSearch query={query} status={status} sort={sort} /> : null}
        </div>

        <div className="pf-id-board">
          <div className="pf-sg-line">
            <Tabs className="pf-filter-tabs pf-id-status" label="Filter by status" value={status} items={IDEA_STATUSES.map((item) => ({ key: item, label: STATUS_LABEL[item], href: boardHref(item, sort, query) }))} />
            <span className="pf-sg-hatch" aria-hidden="true" />
            <p className="pf-sg-count" role="status">{ideas.length} {ideas.length === 1 ? "idea" : "ideas"}<span className="pf-sr"> shown.</span></p>
          </div>
          {ideas.length > 0 ? <IdeaList ideas={ideas} viewerId={viewerId} /> : <NoResults status={status} query={query} />}
        </div>
      </div>
    </div>
  );
}
