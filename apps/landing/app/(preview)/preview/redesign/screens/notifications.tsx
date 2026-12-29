import { NotificationsView } from "@/app/_components/platform/NotificationsView";
import { prefsView, switchableKinds } from "@/lib/platform/notifications";
import { PreviewShell } from "./shell";

const item = (id: string, createdAt: string, title: string, body: string, href: string, read: boolean) => ({ id, title, body, href, read, createdAt: `${createdAt}:00.000Z` });

const ITEMS = [
  item("n1", "2026-12-28T09:12", "Drill Bot needs changes", "Add a photo of the finished motor mount, then ship it again.", "/dashboard/projects/drill-bot", false),
  item("n2", "2026-12-27T20:31", "Your Custom Order has a quote", "Load cell kit, 5 kg: 240 Ore.", "/dashboard/custom-orders/sample-1", false),
  item("n3", "2026-12-26T15:04", "corebit gave kudos to shaftfs", "", "/dashboard/projects/shaftfs", true),
  item("n4", "2026-12-15T08:47", "Order LO-1097 shipped", "It is on its way. Delivery time depends on your region.", "/dashboard/orders/lo-1097", true),
  item("n5", "2026-12-11T17:20", "pickaxe followed you", "", "/dashboard/profile", true),
];

export default function NotificationsScreen() {
  return (
    <PreviewShell current="/dashboard/notifications">
      <NotificationsView items={ITEMS} nextCursor={null} prefs={prefsView([{ kind: "follow", enabled: false }])} kinds={switchableKinds(null)} />
    </PreviewShell>
  );
}
