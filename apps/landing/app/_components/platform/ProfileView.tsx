import type { Avatar } from "@/lib/platform/avatar";
import { dayTotals } from "@/lib/platform/activity";
import { activityModeForProfile, listActivity } from "@/lib/platform/activity-data";
import { db } from "@/lib/platform/db";
import { followCounts } from "@/lib/platform/follows-data";
import { ledgerBalances } from "@/lib/platform/ledger-data";
import { listProfileProjects, listToolsUsedBy } from "@/lib/platform/profile-data";
import type { ProfileTab } from "@/lib/platform/profile-view";
import { readViewer } from "@/lib/platform/session";
import { trackProgressForPerson } from "@/lib/platform/progress-data";
import { BuilderRelation } from "./BuilderRelation";
import { ProfileLayout } from "./ProfileLayout";

type Person = { id: string; handle: string | null; bio: string | null; joinedAt: Date; avatar?: Avatar | null };

// One profile, own or public: reads what the open view needs and hands it to ProfileLayout, which draws it. Every project is public, so a
// visitor sees the same views except banned projects; the own view adds Edit profile and the pending Ore line; the Ore balance is
// public. Everything another builder sees is a handle, never a name.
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

  return (
    <ProfileLayout
      person={person}
      own={own}
      tab={tab}
      balance={balance}
      counts={counts}
      relation={relation}
      rows={rows}
      progress={progress}
      activity={activity ? { totals: dayTotals(activity.entries), now } : null}
      tools={tools}
    />
  );
}
