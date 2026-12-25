import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { listSecondPassProjects, listSecondReviewProjects } from "@/reviewer-dash/lib/db";
import { slackHandles } from "@/reviewer-dash/lib/slack";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { ReviewTable } from "@/reviewer-dash/app/_components/ReviewTable";
import { FinalQueue } from "../FinalQueue";
import type { Query } from "../queue-view";

export const metadata = { title: "Spot check" };
export const dynamic = "force-dynamic";

export default async function SpotCheckPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner && !access.canSecondPass) redirect("/review");

  const kind = access.reviewQueues === "both" ? undefined : access.reviewQueues;
  const source = await listSecondPassProjects(access.session.slackId, kind, { includeClaimed: true });
  const parked = access.canFraudReview ? await listSecondReviewProjects(access.session.slackId, kind, { includeClaimed: true }) : [];
  const handles = await slackHandles(parked.map((p) => p.users?.slack_id));
  return (
    <div className="flex flex-col gap-6">
      <FinalQueue access={access} params={await searchParams} path="/review/spot-check" title="Spot check" icon="checkmark"
        source={source} emptyLabel="Nothing waiting on a spot check right now." />
      {parked.length > 0 && (
        <Card padding="flush">
          <CardHeader title="Waiting for a fraud score" icon="private" count={parked.length} />
          <ReviewTable makerLinks={access.isOwner} rows={parked} handles={handles} flaggedIds={[]} emptyLabel="" />
        </Card>
      )}
    </div>
  );
}
