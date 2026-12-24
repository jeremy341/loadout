import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { listSecondPassProjects } from "@/reviewer-dash/lib/db";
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
  return (
    <FinalQueue access={access} params={await searchParams} path="/review/spot-check" title="Spot check" icon="checkmark"
      source={source} emptyLabel="Nothing waiting on a spot check right now." />
  );
}
