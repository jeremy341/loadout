import type { Metadata } from "next";
import { ReferralsView } from "@/app/_components/platform/ReferralsView";
import { REFERRED_BUILDERS } from "@/lib/platform/referrals";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Referrals - LOADOUT" };

// Referrals: the rule, the link and the list. There is no link and nobody referred yet, and the page says so.
export default async function ReferralsPage() {
  await requireViewer();
  return <ReferralsView builders={REFERRED_BUILDERS} />;
}
