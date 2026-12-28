import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { EmptyState } from "@/components/ui/EmptyState";
import { COMMUNITY_HOME, eventStatus, NEXT_SESSION_LINE, type Session } from "@/lib/platform/community";
import type { EventRow } from "@/lib/platform/community-data";
import { SectionLine } from "../SectionLine";
import { CommunityHead } from "./CommunityHead";
import { EventCard } from "./EventCard";
import { SessionRow } from "./SessionRow";
import "../community-events.css";

type Props = {
  events: readonly EventRow[];
  now: Date;
  // The Show & Tell samples, or null where no sample may show.
  sessions: { upcoming: readonly Session[]; past: readonly Session[] } | null;
};

const statusOf = (event: EventRow, now: Date) => eventStatus({ startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null }, now);

// The Events page as plain props, in two parts that never mix. Team events come first, planned then past, each title linking to its own
// page. Show & Tell fixtures appear only in a visibly labelled sample preview.
export function EventsView({ events, now, sessions }: Readonly<Props>) {
  const past = events.filter((event) => statusOf(event, now) === "ended");
  const upcoming = events.filter((event) => ["upcoming", "live"].includes(statusOf(event, now)));
  // One filled button on the screen: the first planned event the builder has not joined yet (its RSVP is the filled one). Every
  // event in `upcoming` is open for RSVP, because it has not ended.
  const lead = upcoming.find((event) => !event.viewerGoing)?.id;

  return (
    <>
      <CommunityHead title="Events" path={`${COMMUNITY_HOME}/events`}>
        Team events and Show & Tell sessions.
      </CommunityHead>

      <section className="cm-section" aria-labelledby="team-events-heading">
        <SectionLine id="team-events-heading" title="Team events" />
        <h3 id="planned-heading" className="pf-z-heading">Planned</h3>
        {upcoming.length === 0 ? (
          <EmptyState className="pf-empty-wide">No event is planned right now. The team writes one here when the next session is set.</EmptyState>
        ) : (
          <ul className="cm-list">
            {upcoming.map((event, index) => (
              <EventCard key={event.id} event={event} now={now} lead={event.id === lead} featured={index === 0} />
            ))}
          </ul>
        )}

        <p className="cm-note cm-list-note">RSVP saves your place. You can take it back until the event ends.</p>

        {past.length > 0 ? (
          <>
            <h3 id="past-heading" className="pf-z-heading">Past</h3>
            <ul className="cm-list">
              {past.map((event) => (
                <EventCard key={event.id} event={event} now={now} lead={false} />
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section id="show-and-tell" className="cm-show-tell" aria-labelledby="show-and-tell-heading">
        <SectionLine id="show-and-tell-heading" title={<>Show &amp; Tell</>} />
        <p className="cm-note">Sessions where builders show a project they have worked on.</p>
        {sessions ? (
          <>
            <Callout tone="info" title="Sample preview">
              <p>These session titles, builder handles, and projects are examples, not live event records.</p>
            </Callout>
            <div className="cm-show-cols">
              <section className="cm-next" aria-labelledby="show-and-tell-upcoming">
                <h3 id="show-and-tell-upcoming" className="pf-z-heading">Upcoming</h3>
                <p className="cm-next-line">{NEXT_SESSION_LINE}</p>
                <ul className="cm-sessions pf-plate">
                  {sessions.upcoming.map((session) => (
                    <SessionRow key={session.id} session={session} level={4} />
                  ))}
                </ul>
                <p className="cm-closed">Showcase sign-up opens with the community release. Nothing here is saved.</p>
                <Button disabled>Offer a showcase</Button>
              </section>

              <section className="cm-past" aria-labelledby="show-and-tell-past">
                <h3 id="show-and-tell-past" className="pf-z-heading">Past sessions</h3>
                <ul className="cm-sessions pf-plate">
                  {sessions.past.map((session) => (
                    <SessionRow key={session.id} session={session} level={4} />
                  ))}
                </ul>
              </section>
            </div>
          </>
        ) : (
          <EmptyState className="pf-empty-wide">Coming soon. There are no live Show &amp; Tell sessions yet.</EmptyState>
        )}
      </section>
    </>
  );
}
