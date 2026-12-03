import Image from "next/image";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl, Tabs } from "@/components/ui/Tabs";
import type { IdeaRow } from "@/lib/platform/ideas-data";
import { IDEA_STATUSES, type IdeaSort, type IdeaStatus } from "@/lib/platform/ideas";
import { EXPLORE_TABS } from "@/lib/platform/nav";
import { IdeaComposer } from "./IdeaControls";
import { IdeaSearch } from "./IdeaSearch";
import { IdeaList } from "./IdeaSheets";
import { boardHref } from "./idea-href";
import "./filter-rows.css";
import "./ideas.css";

const STATUS_LABEL: Record<IdeaStatus, string> = { open: "Open", taken: "Taken", closed: "Closed" };
const STATUS_EMPTY = {
  taken: "An idea is marked Taken when its author accepts an application.",
  closed: "Authors close an idea when they stop looking for help.",
};
// The two visible orders. Old links using controversial still work.
const SORT_LINKS: readonly { key: IdeaSort; label: string }[] = [{ key: "new", label: "New" }, { key: "top", label: "Top" }];

export function IdeaBoard({ ideas, viewerId, openCount, status, sort, query }: Readonly<{
  ideas: readonly IdeaRow[];
  viewerId: string;
  openCount: number;
  status: IdeaStatus;
  sort: IdeaSort;
  query: string;
}>) {
  const canBrowse = ideas.length > 0 || query !== "";
  const emptyOpen = !canBrowse && status === "open";

  return (
    <div className="pf-id">
      <PageHeader title="Ideas" lead="Post what you want to build. Vote, or offer to help." />

      <div className="pf-rows">
        <Tabs className="pf-section-tabs" label="Explore sections" items={EXPLORE_TABS.map((tab) => ({ key: tab.href, label: tab.label, href: tab.href }))} value="/dashboard/ideas" />

        <div className="pf-id-tools" data-empty={emptyOpen || undefined}>
          {canBrowse ? (
            <div className="pf-id-discovery">
              <SegmentedControl className="pf-id-tabs" label="Sort ideas" value={sort} items={SORT_LINKS.map((item) => ({ ...item, href: boardHref(status, item.key, query) }))} />
              <IdeaSearch query={query} status={status} sort={sort} />
            </div>
          ) : null}
          <SegmentedControl className="pf-id-tabs pf-id-status" label="Filter by status" value={status} items={IDEA_STATUSES.map((item) => ({ key: item, label: STATUS_LABEL[item], href: boardHref(item, sort, query) }))} />

          {/* Keep the composer mounted when sharing the first idea moves it into the toolbar. */}
          <section className={emptyOpen ? "pf-id-action pf-paper" : "pf-id-action"} aria-labelledby={emptyOpen ? "ideas-empty-title" : undefined}>
            {emptyOpen ? (
              <>
                <Image className="pf-z-icon pf-z-ornament" src="/loadout/sprites/document.png" alt="" width={32} height={32} unoptimized />
                <h2 id="ideas-empty-title">No open ideas yet</h2>
              </>
            ) : null}
            <IdeaComposer openCount={openCount} />
          </section>
        </div>

        <p className="pf-sr" role="status">{ideas.length} {ideas.length === 1 ? "idea" : "ideas"} shown.</p>

        {ideas.length > 0 ? (
          <IdeaList ideas={ideas} viewerId={viewerId} />
        ) : query || status !== "open" ? (
          <EmptyState
            title={query ? "No ideas match" : `No ${STATUS_LABEL[status].toLowerCase()} ideas`}
            action={<Button href="/dashboard/ideas" variant="secondary">Clear search and filters</Button>}
          >
            {query ? `No idea title or description matches “${query}”.` : status === "open" ? null : STATUS_EMPTY[status]}
          </EmptyState>
        ) : null}
      </div>
    </div>
  );
}
