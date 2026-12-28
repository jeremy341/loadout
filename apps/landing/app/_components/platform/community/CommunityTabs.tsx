import { Tabs } from "@/components/ui/Tabs";
import { COMMUNITY_TABS, isCommunityTabCurrent } from "@/lib/platform/community";

// The row of Community pages: the shared text tabs in link mode. `path` is the address of the page that draws it, which decides the open tab.
export function CommunityTabs({ path }: Readonly<{ path: string }>) {
  const open = COMMUNITY_TABS.find((tab) => isCommunityTabCurrent(path, tab.href));
  return <Tabs label="Community" value={open?.href ?? ""} items={COMMUNITY_TABS.map((tab) => ({ key: tab.href, label: tab.label, href: tab.href }))} />;
}
