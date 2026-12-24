import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { listProposedBanProjects } from "@/reviewer-dash/lib/db";
import { FinalQueue } from "../FinalQueue";
import type { Query } from "../queue-view";

export const metadata = { title: "Proposed bans" };
export const dynamic = "force-dynamic";

export default async function ProposedBansPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner) redirect("/review");

  const kind = access.reviewQueues === "both" ? undefined : access.reviewQueues;
  const source = await listProposedBanProjects(kind);
  return (
    <FinalQueue access={access} params={await searchParams} path="/review/proposed-bans" title="Proposed bans" icon="flag"
      source={source} emptyLabel="Nothing waiting on a ban decision right now." />
  );
}
