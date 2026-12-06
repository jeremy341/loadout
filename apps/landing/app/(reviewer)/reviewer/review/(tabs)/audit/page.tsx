import { redirect } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { legacyHistoryHref, type Query } from "../queue-view";

export const metadata = { title: "Audit notes" };
export const dynamic = "force-dynamic";

export default async function LegacyHistoryPage({ searchParams }: { searchParams: Promise<Query> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  if (!access.isOwner) redirect("/review");
  redirect(legacyHistoryHref("notes", await searchParams));
}
