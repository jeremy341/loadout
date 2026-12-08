import type { Metadata } from "next";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { EmptyState } from "@/components/ui/EmptyState";
import { CommunityHead } from "@/app/_components/platform/community/CommunityHead";
import { EventCard } from "@/app/_components/platform/community/EventCard";
import { SessionRow } from "@/app/_components/platform/community/SessionRow";
import { communitySamplePreviewOn, eventStatus, NEXT_SESSION_LINE, pastSessions, upcomingSessions } from "@/lib/platform/community";
import { listEvents } from "@/lib/platform/community-data";
import { requireViewer } from "@/lib/platform/session";
import "@/app/_components/platform/community-events.css";

export const metadata: Metadata = { title: "Events - LOADOUT" };

// The Events section, in two parts that never mix. Team events come first: the database events, planned then past, each title
// linking to its own page. Show & Tell fixtures appear only in a visibly labelled sample preview.
export default async function EventsPage() {
  const viewer = await requireViewer();
  const now = new Date();
  const events = await listEvents(viewer.id);
  const upcoming = events.filter((event) => {
    const status = eventStatus({ startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null }, now);
    return status === "upcoming" || status === "live";
  });
  const past = events.filter((event) => eventStatus({ startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null }, now) === "ended");
  // One filled button on the screen: the first planned event the builder has not joined yet (its RSVP is the filled one). Every
  // event in `upcoming` is open for RSVP, because it has not ended.
  const lead = upcoming.find((event) => !event.viewerGoing)?.id;
  const samplePreview = communitySamplePreviewOn();
  const sessionsUpcoming = upcomingSessions();
  const sessionsPast = pastSessions();

  return (
    <>
      <CommunityHead
        title="Events"
      >
        Team events and Show & Tell sessions.
      </CommunityHead>

      <section className="cm-section" aria-labelledby="team-events-heading">
        <h2 id="team-events-heading" className="pf-z-heading">Team events</h2>
        <h3 id="planned-heading" className="pf-z-heading">Planned</h3>
        {upcoming.length === 0 ? (
          <EmptyState className="pf-paper">No event is planned right now. The team writes one here when the next session is set.</EmptyState>
        ) : (
          <ul className="cm-list">
            {upcoming.map((event) => (
              <EventCard key={event.id} event={event} now={now} lead={event.id === lead} />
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
        <h2 id="show-and-tell-heading" className="pf-z-heading">Show &amp; Tell</h2>
        <p className="cm-note">Sessions where builders show a project they have worked on.</p>
        {samplePreview ? (
          <>
            <Callout tone="info" title="Sample preview">
              <p>These session titles, builder handles, and projects are examples, not live event records.</p>
            </Callout>
            <section className="cm-next pf-paper" aria-labelledby="show-and-tell-upcoming">
              <h3 id="show-and-tell-upcoming" className="pf-z-heading">Upcoming</h3>
              <p className="cm-next-line">{NEXT_SESSION_LINE}</p>
              <ul className="cm-sessions">
                {sessionsUpcoming.map((session) => (
                  <SessionRow key={session.id} session={session} level={4} />
                ))}
              </ul>
              <p className="cm-closed">Showcase sign-up opens with the community release. Nothing here is saved.</p>
              <Button disabled>Offer a showcase</Button>
            </section>

            <section className="cm-plain" aria-labelledby="show-and-tell-past">
              <h3 id="show-and-tell-past" className="pf-z-heading">Past sessions</h3>
              <ul className="cm-sessions">
                {sessionsPast.map((session) => (
                  <SessionRow key={session.id} session={session} level={4} />
                ))}
              </ul>
            </section>
          </>
        ) : (
          <EmptyState className="pf-paper">Coming soon. There are no live Show &amp; Tell sessions yet.</EmptyState>
        )}
      </section>
    </>
  );
}
