import Link from "next/link";
import type { Avatar } from "@/lib/platform/avatar";
import { dayTotals } from "@/lib/platform/activity";
import { activityModeForProfile, listActivity } from "@/lib/platform/activity-data";
import { db } from "@/lib/platform/db";
import { followCounts } from "@/lib/platform/follows-data";
import { ledgerBalances } from "@/lib/platform/ledger-data";
import { listProfileProjects, listToolsUsedBy } from "@/lib/platform/profile-data";
import { PUBLIC_LEVELS_ENABLED, topTrack, type ProfileTab } from "@/lib/platform/profile-view";
import { readViewer } from "@/lib/platform/session";
import { trackProgressForPerson } from "@/lib/platform/progress-data";
import { ProfileSections } from "./ProfileSections";
import { ActivityHeatmap } from "./ActivityHeatmap";
import { BuilderRelation } from "./BuilderRelation";
import { ChooseHandle, ProfileIdentity } from "./ProfileIdentity";
import { ProfileEditDialog } from "./ProfileEditDialog";
import { ProfileBadges } from "./ProfileBadges";
import { ProfileProjects } from "./ProfileProjects";
import { ProfileToolbelt } from "./ProfileToolbelt";
import "./profile.css";

type Person = { id: string; handle: string | null; bio: string | null; joinedAt: Date; avatar?: Avatar | null };

// One profile page, own or public. A back link, the identity block (picture or plate, handle, bio, counts, Ore, the buttons), then
// four views as text tabs: Overview (Track levels and the latest projects), Projects, Activity (the heatmap) and Toolbelt (the tools
// this builder equips). Each tab is a link (?tab=), so a view can be shared and works without script, and only the open view is read.
// Every project is public, so a visitor sees the same views except banned projects; the own view adds Edit profile and the pending Ore
// line; the Ore balance is public. Everything another builder sees is a handle, never a name.
export async function ProfileView({ person, own, tab }: Readonly<{ person: Person; own: boolean; tab: ProfileTab }>) {
  const now = new Date();
  const wantsProjects = tab === "overview" || tab === "projects";
  const [rows, activity, balance, counts, tools, progress] = await Promise.all([
    wantsProjects ? listProfileProjects(person.id, own ? "all" : "public") : Promise.resolve([]),
    tab === "activity" ? listActivity(person.id, now, activityModeForProfile(own)) : Promise.resolve(null),
    ledgerBalances(person.id),
    followCounts(person.id),
    tab === "toolbelt" ? listToolsUsedBy(person.id) : Promise.resolve([]),
    trackProgressForPerson(person.id),
  ]);

  // The follow and block controls are for a visitor only: whether they follow this builder and whether they have blocked them.
  let relation: React.ReactNode = null;
  if (!own && person.handle) {
    const viewer = await readViewer();
    if (viewer) {
      const [follow, block] = await Promise.all([
        db().follow.findUnique({ where: { followerId_followeeId: { followerId: viewer.id, followeeId: person.id } }, select: { followerId: true } }),
        db().block.findUnique({ where: { blockerId_blockedId: { blockerId: viewer.id, blockedId: person.id } }, select: { blockerId: true } }),
      ]);
      relation = <BuilderRelation handle={person.handle} following={follow !== null} blocked={block !== null} />;
    }
  }

  const top = own || PUBLIC_LEVELS_ENABLED ? topTrack(progress) : null;
  const base = own ? "/dashboard/profile" : `/dashboard/builders/${person.handle ?? ""}`;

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
            {tab === "activity" && activity ? <ActivityHeatmap totals={dayTotals(activity.entries)} now={now} own={own} /> : null}
            {tab === "toolbelt" ? <ProfileToolbelt tools={tools} own={own} /> : null}
          </ProfileSections>
        </>
      ) : (
        <ChooseHandle />
      )}
    </div>
  );
}
