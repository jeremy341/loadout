import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { reviewHref, type Query } from "../queue-view";

export const metadata = { title: "Proposed bans" };
export const dynamic = "force-dynamic";

export default async function ProposedBansPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner) redirect("/review");
  redirect(reviewHref("/review/second-pass", { ...await searchParams, view: "bans" }));
}
