import { describe, expect, test } from "bun:test";
import {
  authorHandles,
  COUNTED_RSVP_WHERE,
  eventPageRow,
  LIVE_EVENT_WHERE,
  newsRowFrom,
} from "./community-data";

// The database reads are not run here: the filters they use and the rows they turn into are plain values, and these tests pin them.
// A stopped event is never listed or opened, and a banned builder's RSVP is never counted.

const when = new Date("2026-12-05T18:00:00Z");
const event = {
  id: "ev1",
  title: "Hardware night",
  body: "Bring a board.",
  kind: "team",
  startsAt: when,
  endsAt: null,
  stoppedAt: null,
};

describe("the shared event filters", () => {
  test("the list and the page both leave out a stopped event", () => {
    expect(LIVE_EVENT_WHERE).toEqual({ stoppedAt: null });
  });

  test("the RSVP count leaves out banned builders", () => {
    expect(COUNTED_RSVP_WHERE).toEqual({ person: { bannedAt: null } });
  });
});

describe("one event for its page", () => {
  test("a live event keeps its fields, the count and whether the viewer is going", () => {
    expect(eventPageRow(event, 7, true)).toEqual({
      id: "ev1",
      title: "Hardware night",
      body: "Bring a board.",
      kind: "team",
      startsAt: when,
      endsAt: null,
      rsvpCount: 7,
      viewerGoing: true,
    });
  });

  test("a stopped event is null, however many people had RSVPed", () => {
    expect(eventPageRow({ ...event, stoppedAt: new Date("2026-12-04T10:00:00Z") }, 12, false)).toBeNull();
  });

  test("an unknown event is null", () => {
    expect(eventPageRow(null, 0, false)).toBeNull();
  });
});

describe("news authors", () => {
  const people = [
    { id: "p-staff", handle: "lintel", bannedAt: null },
    { id: "p-banned", handle: "pennant", bannedAt: new Date("2026-11-30T00:00:00Z") },
    { id: "p-no-handle", handle: null, bannedAt: null },
  ];
  const note = { id: "n1", title: "Era news", body: "Hello.", publishedAt: when };

  test("a live author's handle is shown", () => {
    expect(newsRowFrom({ ...note, authorId: "p-staff" }, authorHandles(people)).authorHandle).toBe("lintel");
  });

  test("a banned author's handle is left out", () => {
    expect(newsRowFrom({ ...note, authorId: "p-banned" }, authorHandles(people)).authorHandle).toBeNull();
  });

  test("an author with no handle, or no row at all, is anonymous", () => {
    expect(newsRowFrom({ ...note, authorId: "p-no-handle" }, authorHandles(people)).authorHandle).toBeNull();
    expect(newsRowFrom({ ...note, authorId: "p-missing" }, authorHandles(people)).authorHandle).toBeNull();
  });

  test("the note keeps its title, body, date and author id", () => {
    expect(newsRowFrom({ ...note, authorId: "p-staff" }, authorHandles(people))).toEqual({
      id: "n1",
      title: "Era news",
      body: "Hello.",
      publishedAt: when,
      authorId: "p-staff",
      authorHandle: "lintel",
    });
  });
});
