import Link from "next/link";
import { COMMUNITY_HOME, EVENT_STATUS_LABELS, eventStatus, isRsvpOpen, rsvpCountText } from "@/lib/platform/community";
import type { EventRow } from "@/lib/platform/community-data";
import { RsvpButton } from "@/app/_components/platform/community/RsvpButton";
import { eventDay, eventKindLabel, eventTimes } from "@/app/_components/platform/community/EventTimes";

// One team event on the Events list: the kind and status, the title (a link to the event's own page), the body, then the date,
// the times, the RSVP while it is open and the count of builders going. Never who is going. A past event has no RSVP.
// `lead` marks the one event whose RSVP is the screen's filled button; `featured` puts the next event on the torn sheet, the rest are
// rows of a plate.
export function EventCard({ event, now, lead, featured = false, level = 4 }: Readonly<{ event: EventRow; now: Date; lead: boolean; featured?: boolean; level?: 3 | 4 }>) {
  const timing = { startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null };
  const status = eventStatus(timing, now);
  const Heading = level === 3 ? "h3" : "h4";
  return (
    <li className={featured ? "cm-event pf-paper pf-z-sheet" : "cm-event"}>
      <div className="cm-event-grid">
        <div className="cm-event-main">
          <span className="cm-kicker">
            {eventKindLabel(event.kind)}, {EVENT_STATUS_LABELS[status]}
          </span>
          <Heading className="cm-event-title pf-z-heading">
            <Link href={`${COMMUNITY_HOME}/events/${event.id}`}>{event.title}</Link>
          </Heading>
          <p className="cm-event-text">{event.body}</p>
        </div>
        <div className="cm-event-side">
          <p className="cm-event-day pf-z-figure">
            <span className="pf-sr">Date: </span>
            {eventDay(event.startsAt)}
          </p>
          <p className="cm-event-times">{eventTimes(event)}</p>
          {status === "ended" ? null : <RsvpButton eventId={event.id} going={event.viewerGoing} open={isRsvpOpen(timing, now)} primary={lead} />}
          <p className="cm-count">{rsvpCountText(event.rsvpCount)}</p>
        </div>
      </div>
    </li>
  );
}
