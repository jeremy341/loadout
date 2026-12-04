import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { CommunityTabs } from "@/app/_components/platform/community/CommunityTabs";

// The note for sample data. It goes only where sample data is on screen: the Era numbers on This Era, the Show & Tell sessions and
// their pages, and the Suggestions pages. Real events, news and the leaderboard never carry it.
export function CommunitySampleNote() {
  return <p className="cm-staging">Sample Era numbers, suggestions and sessions. Closed beta.</p>;
}

export function CommunityHead({
  title,
  children,
  back,
  sample = false,
}: Readonly<{ title: string; children?: ReactNode; back?: ReactNode; sample?: boolean }>) {
  return (
    <>
      {back}
      <PageHeader title={title} lead={children} />
      <CommunityTabs />
      {sample ? <CommunitySampleNote /> : null}
    </>
  );
}
