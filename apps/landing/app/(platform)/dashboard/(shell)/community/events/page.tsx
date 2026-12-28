import type { Metadata } from "next";
import { EventsView } from "@/app/_components/platform/community/EventsView";
import { communitySamplePreviewOn, pastSessions, upcomingSessions } from "@/lib/platform/community";
import { listEvents } from "@/lib/platform/community-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Events - LOADOUT" };

export default async function EventsPage() {
  const viewer = await requireViewer();
  const now = new Date();
  const events = await listEvents(viewer.id);
  const sessions = communitySamplePreviewOn() ? { upcoming: upcomingSessions(), past: pastSessions() } : null;

  return <EventsView events={events} now={now} sessions={sessions} />;
}
