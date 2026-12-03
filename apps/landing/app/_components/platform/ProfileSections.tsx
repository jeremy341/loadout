import type { ReactNode } from "react";
import { Tabs } from "@/components/ui/Tabs";
import { PROFILE_TABS, profileTabHref, type ProfileTab } from "@/lib/platform/profile-view";
import "./filter-rows.css";

const LABELS: Record<ProfileTab, string> = { overview: "Overview", projects: "Projects", activity: "Activity", toolbelt: "Toolbelt" };

// The four views of a profile as text tabs. Each one is a link (the address carries ?tab=), so the open view is right on first paint
// and a reload or a shared link keeps it. The panel under the strip is the one view the server rendered.
export function ProfileSections({ base, tab, children }: Readonly<{ base: string; tab: ProfileTab; children: ReactNode }>) {
  return (
    <>
      <Tabs className="pf-pr-tabs pf-section-tabs" label="Profile sections" value={tab} items={PROFILE_TABS.map((key) => ({ key, label: LABELS[key], href: profileTabHref(base, key) }))} />
      <div className="pf-pr-panel" data-tab={tab}>
        {children}
      </div>
    </>
  );
}
