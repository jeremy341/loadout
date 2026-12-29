import { PageHeader } from "@/components/ui/PageHeader";
import type { NotificationItem } from "@/app/(platform)/dashboard/(shell)/notifications/actions";
import type { NotificationKind } from "@/lib/platform/notifications";
import { NotificationPrefs } from "./NotificationPrefs";
import { NotificationsList } from "./NotificationsList";

// The Notifications page as plain props: what happened, beside the switches that decide what is sent.
export function NotificationsView({ items, nextCursor, prefs, kinds }: Readonly<{ items: NotificationItem[]; nextCursor: string | null; prefs: Record<NotificationKind, boolean>; kinds: readonly NotificationKind[] }>) {
  return (
    <div className="pf-nt" data-empty={items.length === 0 ? "true" : undefined}>
      <PageHeader title="Notifications" lead="What happened on your projects and profile, newest first." />
      <NotificationsList initialItems={items} initialCursor={nextCursor} />
      <NotificationPrefs initial={prefs} kinds={kinds} />
    </div>
  );
}
