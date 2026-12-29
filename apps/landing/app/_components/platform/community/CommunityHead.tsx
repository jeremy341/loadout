import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { CommunityTabs } from "@/app/_components/platform/community/CommunityTabs";
import "../filter-rows.css";
import "../community.css";

// The opening of every Community page: the heading, one line, then the row of Community pages. The content follows at once.
export function CommunityHead({ title, path, children, back }: Readonly<{ title: string; path: string; children?: ReactNode; back?: ReactNode }>) {
  return (
    <>
      {back}
      <PageHeader art={title === "Leaderboard" ? "progression" : "hero-right"} className="cm-head" title={title} lead={children} />
      <CommunityTabs path={path} />
    </>
  );
}
