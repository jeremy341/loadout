"use client";

import { usePathname } from "next/navigation";
import { Tabs } from "@/components/ui/Tabs";
import { COMMUNITY_TABS, isCommunityTabCurrent } from "@/lib/platform/community";

// The row of Community pages: the shared text tabs in link mode. It needs the current address to mark the open tab, which is the
// only reason this is a client component, as with the main navigation.
export function CommunityTabs() {
  const pathname = usePathname();
  const open = COMMUNITY_TABS.find((tab) => isCommunityTabCurrent(pathname, tab.href));
  return <Tabs label="Community" value={open?.href ?? ""} items={COMMUNITY_TABS.map((tab) => ({ key: tab.href, label: tab.label, href: tab.href }))} />;
}
