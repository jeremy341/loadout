import Link from "next/link";
import type { ComponentProps } from "react";
import type { ProfileProjectRow, ToolUsedRow } from "@/lib/platform/profile-data";
import { PUBLIC_LEVELS_ENABLED, topTrack, type ProfileTab } from "@/lib/platform/profile-view";
import type { TrackProgress } from "@/lib/platform/progress";
import { ActivityHeatmap } from "./ActivityHeatmap";
import { ProfileBadges } from "./ProfileBadges";
import { ProfileEditDialog } from "./ProfileEditDialog";
import { ChooseHandle, ProfileIdentity } from "./ProfileIdentity";
import { ProfileProjects } from "./ProfileProjects";
import { ProfileSections } from "./ProfileSections";
import { ProfileToolbelt } from "./ProfileToolbelt";
import "./profile.css";

type Identity = ComponentProps<typeof ProfileIdentity>;

type Props = Pick<Identity, "balance" | "counts" | "relation"> & {
  person: Pick<Identity, "bio"> & { handle: string | null; avatar?: Identity["avatar"] };
  own: boolean;
  tab: ProfileTab;
  // Only the open view's data is filled in; the rest is empty.
  rows: ProfileProjectRow[];
  progress: readonly TrackProgress[];
  activity: { totals: Record<string, number>; now: Date } | null;
  tools: ToolUsedRow[];
};

// A profile as plain props. A back link, the identity sheet, then four views as text tabs: Overview (track levels and the latest
// projects), Projects, Activity (the heatmap) and Toolbelt (the tools this builder equips). Each tab is a link (?tab=), so a view can
// be shared and works without script.
export function ProfileLayout({ person, own, tab, balance, counts, relation, rows, progress, activity, tools }: Readonly<Props>) {
  const base = own ? "/dashboard/profile" : `/dashboard/builders/${person.handle ?? ""}`;
  const top = own || PUBLIC_LEVELS_ENABLED ? topTrack(progress) : null;
  return (
    <div className="pf-pr">
      {own ? <ProfileEditDialog handle={person.handle} bio={person.bio} /> : null}
      <div className="pf-crumbs">
        <Link className="pf-back" href={own ? "/dashboard/projects" : "/dashboard/explore"}>
          <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
            <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
          </svg>
          {own ? "Back to Projects" : "Back to Explore"}
        </Link>
      </div>

      {person.handle ? (
        <>
          <ProfileIdentity handle={person.handle} bio={person.bio} top={top} own={own} balance={balance} avatar={person.avatar ?? null} counts={counts} relation={relation} />
          <ProfileSections base={base} tab={tab}>
            {tab === "overview" ? (
              <>
                <ProfileBadges progress={progress} />
                <ProfileProjects rows={rows} own={own} limit={3} allHref={`${base}?tab=projects`} />
              </>
            ) : null}
            {tab === "projects" ? <ProfileProjects rows={rows} own={own} /> : null}
            {tab === "activity" && activity ? <ActivityHeatmap totals={activity.totals} now={activity.now} own={own} /> : null}
            {tab === "toolbelt" ? <ProfileToolbelt tools={tools} own={own} /> : null}
          </ProfileSections>
        </>
      ) : (
        <ChooseHandle />
      )}
    </div>
  );
}
