import { PageSkeleton } from "@/app/_components/platform/PageSkeleton";

export default function NotificationsLoading() {
  return <PageSkeleton label="Loading notifications" blocks={4} />;
}
