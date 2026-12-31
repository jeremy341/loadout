import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { RsvpButton } from "@/app/_components/platform/community/RsvpButton";
import { utcClock, utcDay } from "@/app/_components/platform/community/dates";
import { COMMUNITY_HOME, EVENT_STATUS_LABELS, eventStatus, isRsvpOpen, rsvpCountText } from "@/lib/platform/community";
import type { EventRow } from "@/lib/platform/community-data";

// The next team event on This Era: the soonest one that is upcoming or happening now, as a ticket with its time in UTC, the one RSVP
// control on the page and the count of builders going (never who). Its text is on its own page. With no such event it says so in one
// sentence.
export function NextUp({ event }: Readonly<{ event: EventRow | null }>) {
  if (!event) {
    return (
      <section className="cm-era-next pf-paper pf-z-sheet" aria-labelledby="cm-era-next-title">
        <h2 id="cm-era-next-title" className="pf-z-heading">Next event</h2>
        <p className="cm-era-next-text">No team event is planned yet.</p>
        <p className="cm-era-next-link"><Button variant="tag" href={`${COMMUNITY_HOME}/events`}>All events</Button></p>
      </section>
    );
  }

  // listEvents only returns events that are not stopped, so the window carries no stop.
  const window = { startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null };
  const start = event.startsAt;
  const clock = event.endsAt ? `${utcClock(start)} to ${utcClock(event.endsAt)} UTC` : `${utcClock(start)} UTC`;
  return (
    <section className="cm-era-next cm-era-ticket pf-paper pf-z-sheet" aria-labelledby="cm-era-next-title">
      <p className="cm-ticket-date" aria-hidden="true">
        <span className="cm-ticket-day">{start.getUTCDate()}</span>
        <span className="cm-ticket-month">{start.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}</span>
      </p>
      <div className="cm-ticket-body">
        <h2 id="cm-era-next-title" className="pf-z-heading">Next event</h2>
        <h3 className="cm-era-next-title pf-z-heading">
          <Link href={`${COMMUNITY_HOME}/events/${event.id}`}>{event.title}</Link>
        </h3>
        <p className="cm-when">
          {EVENT_STATUS_LABELS[eventStatus(window)]} &middot; {utcDay(start)}, {clock}
        </p>
        <div className="cm-ticket-act">
          <RsvpButton eventId={event.id} going={event.viewerGoing} open={isRsvpOpen(window)} />
          <p className="cm-era-next-count">{rsvpCountText(event.rsvpCount)}</p>
        </div>
      </div>
    </section>
  );
}
