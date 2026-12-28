import { EventsView } from "@/app/_components/platform/community/EventsView";
import { SESSIONS } from "@/lib/platform/community";
import { sampleEvents } from "./community-sample";
import { PreviewShell } from "./shell";

const SAMPLE_SESSIONS = {
  upcoming: SESSIONS.filter((session) => session.status === "upcoming"),
  past: SESSIONS.filter((session) => session.status === "past").toReversed(),
};

export default function EventsScreen() {
  const now = new Date();
  return (
    <PreviewShell current="/dashboard/community">
      <EventsView events={sampleEvents(now)} now={now} sessions={SAMPLE_SESSIONS} />
    </PreviewShell>
  );
}
