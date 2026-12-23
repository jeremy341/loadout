import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requirePage, landingFor } from "@/reviewer-dash/lib/guard";
import { countPendingByKind, countPendingReviews, countSecondPassProjects, listProposedBanProjects } from "@/reviewer-dash/lib/db";
import { ReviewTabs } from "@/reviewer-dash/app/_components/ReviewTabs";
import DataScopeNote from "@/reviewer-dash/app/_ui/DataScopeNote";
import { PageHeader } from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

type TabProps = React.ComponentProps<typeof ReviewTabs>;

// Streams badges
async function ReviewTabsWithCounts({
  wants,
  access,
  ...tabProps
}: Omit<TabProps, "pending" | "secondPassCount" | "queues" | "queueScope"> & {
  wants: { pending: boolean; secondPass: boolean; proposedBans: boolean };
  access: { reviewQueues: "software" | "hardware" | "both" };
}) {
  // A reviewer limited to one queue is counted that queue only. One who can open both also gets the split, so the badge can follow the
  // queue the page lists instead of adding software and hardware together.
  const queue = access.reviewQueues === "both" ? undefined : access.reviewQueues;
  const [pending, queues, secondPass, proposedBans] = await Promise.all([
    wants.pending && queue ? countPendingReviews({ kind: queue }) : undefined,
    wants.pending && !queue ? countPendingByKind() : undefined,
    wants.secondPass ? countSecondPassProjects(queue) : undefined,
    wants.proposedBans ? listProposedBanProjects(queue).then((rows) => rows.length) : 0,
  ]);
  return (
    <ReviewTabs
      {...tabProps}
      queues={queues}
      queueScope={access.reviewQueues}
      pending={pending}
      secondPassCount={secondPass === undefined ? undefined : secondPass + proposedBans}
    />
  );
}

// Shared chrome for every /review/* tab. Keeping the tab bar (and its badge
// count queries) in the layout means it stays mounted across tab clicks, and
// loading.tsx only swaps the content below it.
export default async function ReviewLayout({ children }: { children: React.ReactNode }) {
  // Integrity reviewers get in too, but only to the Integrity reviews tab: every
  // other tab page re-checks requirePage("reviewer") and bounces them.
  const access = await requirePage("staff");
  if (!access.isReviewer && !access.canFraudReview) redirect(landingFor(access));
  const fraudOnly = !access.isReviewer && !access.isOwner;
  // Second pass is worked by owners and final reviewers (second_pass).
  const canSecondPass = access.isOwner || access.canSecondPass;
  const tabProps = {
    isSuper: access.isOwner,
    canSecondPass,
    canFraudReview: access.canFraudReview,
    fraudOnly,
  };
  const wants = { pending: !fraudOnly, secondPass: canSecondPass, proposedBans: access.isOwner };

  return (
    <div>
      <PageHeader title="Review" dataNote={false} />
      <Suspense fallback={<ReviewTabs {...tabProps} />}>
        <ReviewTabsWithCounts {...tabProps} access={access} wants={wants} />
      </Suspense>
      <div className="mb-4 empty:hidden">
        <DataScopeNote />
      </div>
      {children}
    </div>
  );
}
