import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { listSecondPassProjects, listSecondReviewProjects } from "@/reviewer-dash/lib/db";
import { slackHandles } from "@/reviewer-dash/lib/slack";
import { ReviewTable } from "@/reviewer-dash/app/_components/ReviewTable";
import { erasureDays } from "@/reviewer-dash/app/_components/ErasureNotice";
import { Card, CardHeader, Muted } from "@/reviewer-dash/app/_ui/ui";
import { approvesWithoutFraudScore } from "@/lib/platform/fraud/config";
import { FinalQueue } from "../FinalQueue";
import type { Query } from "../queue-view";

export const metadata = { title: "Spot check" };
export const dynamic = "force-dynamic";

export default async function SpotCheckPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner && !access.canSecondPass) redirect("/review");

  const kind = access.reviewQueues === "both" ? undefined : access.reviewQueues;
  const source = await listSecondPassProjects(access.session.slackId, kind, { includeClaimed: true, hideOwnPass: !access.isOwner });
  const parked = await listSecondReviewProjects(access.session.slackId, kind, { includeClaimed: true });
  const handles = await slackHandles(parked.map((p) => p.users?.slack_id));
  const noScoreComing = approvesWithoutFraudScore();
  return (
    <div className="flex flex-col gap-6">
      <FinalQueue access={access} params={await searchParams} path="/review/spot-check" title="Spot check" icon="checkmark"
        source={source} emptyLabel="Nothing waiting on a spot check right now." />
      {parked.length > 0 && (
        <Card padding="flush">
          <CardHeader title={noScoreComing ? "Parked with no fraud score" : "Waiting for a fraud score"} icon="clock" count={parked.length} />
          <div className="border-b border-[var(--border)] px-4 py-3">
            <Muted className="text-sm">
              {noScoreComing
                ? "Passed the first pass. No fraud score will come: Telescreen is not set up. Open a ship to move it to Spot check without one."
                : "Passed the first pass. A ship moves up to Spot check when Telescreen returns its score."}
            </Muted>
          </div>
          <ReviewTable makerLinks={access.isOwner} rows={parked} handles={handles} flaggedIds={[]} emptyLabel="" erasure={await erasureDays(parked, access.session.personId)} />
        </Card>
      )}
    </div>
  );
}
