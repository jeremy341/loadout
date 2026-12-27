import { RsvpButton } from "@/app/_components/platform/community/RsvpButton";
import { eventKindLabel, eventTimes } from "@/app/_components/platform/community/EventTimes";
import { utcDay } from "@/app/_components/platform/community/dates";
import { EVENT_STATUS_LABELS, eventStatus, isRsvpOpen, rsvpCountText } from "@/lib/platform/community";
import type { EventRow } from "@/lib/platform/community-data";

// The events that have not ended, soonest first, one ruled row each: the day as the figure, what it is, and the RSVP. The row is the
// whole event, so there is no page behind it. The count is shown, never who is going. The first event the builder has not joined
// has the page's one filled button.
export function EventList({ events, now }: Readonly<{ events: readonly EventRow[]; now: Date }>) {
  if (events.length === 0) return <p className="cm-empty">No event is planned yet.</p>;

  const lead = events.find((event) => !event.viewerGoing)?.id;
  return (
    <ul className="cm-events">
      {events.map((event) => {
        // listEvents only returns events that are not stopped, so the window carries no stop.
        const timing = { startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null };
        const status = eventStatus(timing, now);
        return (
          <li key={event.id} id={`event-${event.id}`} className="cm-event">
            <p className="cm-event-date">
              <span className="pf-sr">{utcDay(event.startsAt)}</span>
              <span className="cm-event-day" aria-hidden="true">{event.startsAt.getUTCDate()}</span>
              <span className="cm-event-month" aria-hidden="true">{event.startsAt.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}</span>
            </p>
            <div className="cm-event-main">
              <h3 className="pf-z-heading">{event.title}</h3>
              <p className="cm-event-meta">
                {status === "live" ? <strong>{EVENT_STATUS_LABELS.live}</strong> : null}
                <span>{eventKindLabel(event.kind)}</span>
                <span>{eventTimes(event)}</span>
              </p>
              <p className="cm-event-text">{event.body}</p>
            </div>
            <div className="cm-event-act">
              <RsvpButton eventId={event.id} going={event.viewerGoing} open={isRsvpOpen(timing, now)} primary={event.id === lead} />
              <p className="cm-count">{rsvpCountText(event.rsvpCount)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
