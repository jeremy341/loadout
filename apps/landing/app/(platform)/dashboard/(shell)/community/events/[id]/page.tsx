import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DataList, DataRow } from "@/components/ui/Data";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { BackLink } from "@/app/_components/platform/community/Parts";
import { RsvpButton } from "@/app/_components/platform/community/RsvpButton";
import { eventDate, eventKindLabel, eventTimes } from "@/app/_components/platform/community/EventTimes";
import { COMMUNITY_HOME, EVENT_STATUS_LABELS, eventStatus, isRsvpOpen, rsvpCountText } from "@/lib/platform/community";
import { getEvent } from "@/lib/platform/community-data";
import { requireViewer } from "@/lib/platform/session";
import "@/app/_components/platform/community-events.css";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const viewer = await requireViewer();
  const event = await getEvent(viewer.id, (await params).id);
  return { title: event ? `${event.title} - LOADOUT` : "Event - LOADOUT" };
}

// One team event, read only, with the same rules as its row on the Events list: its date and UTC times, its body, the count of
// builders going (never who), and an RSVP while it is open. A stopped or unknown event is a 404 (getEvent).
export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const event = await getEvent(viewer.id, id);
  if (!event) notFound();

  const now = new Date();
  const timing = { startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null };
  const status = eventStatus(timing, now);
  const open = isRsvpOpen(timing, now);

  return (
    <>
      <CommunityHead title={event.title} path={`${COMMUNITY_HOME}/events/${event.id}`} back={<BackLink href={`${COMMUNITY_HOME}/events`}>Back to Events</BackLink>}>
        {`${eventKindLabel(event.kind)}, ${EVENT_STATUS_LABELS[status]}`}
      </CommunityHead>

      <article className="cm-detail pf-paper pf-z-sheet">
        <DataList className="cm-facts">
          <DataRow label="Date">{eventDate(event.startsAt)}</DataRow>
          <DataRow label="Time">{eventTimes(event)}</DataRow>
          <DataRow label="Going">{rsvpCountText(event.rsvpCount)}</DataRow>
        </DataList>

        <section className="cm-event-sheet" aria-labelledby="event-about-title">
          <h2 id="event-about-title" className="pf-z-heading">About the event</h2>
          <p>{event.body}</p>
        </section>

        <section className="cm-event-rsvp" aria-labelledby="event-rsvp-title">
          <h2 id="event-rsvp-title" className="pf-z-heading">RSVP</h2>
          {status === "ended" ? (
            <p className="cm-closed">This event has ended, so RSVP is closed.</p>
          ) : (
            <RsvpButton eventId={event.id} going={event.viewerGoing} open={open} primary={!event.viewerGoing} />
          )}
        </section>
      </article>
    </>
  );
}
