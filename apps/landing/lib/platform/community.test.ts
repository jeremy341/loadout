import { describe, expect, test } from "bun:test";
import {
  BUILDERS,
  COMMUNITY_TABS,
  communityTabFor,
  depthLabel,
  EVENT_STATUS_LABELS,
  eventStatus,
  goalPercent,
  goalValueText,
  isCommunityTabCurrent,
  isRsvpOpen,
  leaderboardHref,
  parseLeaderboardRange,
  pastSessions,
  rankRows,
  rsvpCountText,
  SESSIONS,
  upcomingSessions,
  visibleSnapshotRows,
  eraBannerText,
  formatEraNumber,
  eraPointsFromMinutes,
  eraProgress,
  ERA_BONUS_PERCENT,
  GOALS,
  isEraReady,
  makeEraState,
  SAMPLE_ERA,
  findSession,
} from "./community";
import { TRACKS } from "./progress";

const testEnv: Record<string, string | undefined> = process.env;

describe("tabs", () => {
  const ERA = "/dashboard/community";
  const EVENTS = "/dashboard/community/events";
  const LEADERBOARD = "/dashboard/community/leaderboard";

  test("every Community page highlights its tab", () => {
    const pages: [string, string][] = [
      ["/dashboard/community", ERA],
      ["/dashboard/community/news", ERA],
      ["/dashboard/community/news/a1b2c3", ERA],
      ["/dashboard/community/events", EVENTS],
      ["/dashboard/community/events/a1b2c3", EVENTS],
      ["/dashboard/community/show-and-tell/s2", EVENTS],
      ["/dashboard/community/leaderboard", LEADERBOARD],
    ];
    for (const [pathname, tab] of pages) {
      expect(communityTabFor(pathname)).toBe(tab);
      for (const { href } of COMMUNITY_TABS) expect(isCommunityTabCurrent(pathname, href)).toBe(href === tab);
    }
  });

  test("a query string and a trailing slash do not change the tab", () => {
    expect(communityTabFor("/dashboard/community/leaderboard?range=all")).toBe(LEADERBOARD);
    expect(communityTabFor("/dashboard/community/leaderboard/")).toBe(LEADERBOARD);
    expect(communityTabFor("/dashboard/community/events#show-and-tell")).toBe(EVENTS);
  });

  test("removed and unknown addresses highlight no tab", () => {
    const unknown = [
      "/dashboard/community/goals",
      "/dashboard/community/show-and-tell",
      "/dashboard/community/ideas",
      "/dashboard/community/ideas/pin-a-project",
      "/dashboard/community/news/a/b",
      "/dashboard/community/events/a/b",
      "/dashboard/communityx",
      "/dashboard/community/nope",
    ];
    for (const pathname of unknown) {
      expect(communityTabFor(pathname)).toBeNull();
      for (const { href } of COMMUNITY_TABS) expect(isCommunityTabCurrent(pathname, href)).toBe(false);
    }
  });

  test("the three tabs are This Era, Events and Leaderboard, in that order", () => {
    expect(COMMUNITY_TABS.map((tab) => tab.label)).toEqual(["This Era", "Events", "Leaderboard"]);
    expect(COMMUNITY_TABS.map((tab) => tab.href)).toEqual([ERA, EVENTS, LEADERBOARD]);
  });
});

describe("sample Era state", () => {
  test("is typed sample data: stage, points, one threshold, days open and the minimum", () => {
    expect(SAMPLE_ERA.name).toBe("Electrification");
    expect(SAMPLE_ERA.stageIndex).toBe(1);
    expect(SAMPLE_ERA.points).toBe(1240);
    expect(SAMPLE_ERA.threshold).toBe(2000);
    expect(SAMPLE_ERA.ready).toBe(false);
    expect(ERA_BONUS_PERCENT).toBe(10);
  });

  test("ready needs only the goal: no minimum number of days", () => {
    expect(isEraReady({ points: 2000, threshold: 2000 })).toBe(true);
    expect(isEraReady({ points: 2400, threshold: 2000 })).toBe(true);
    expect(isEraReady({ points: 1999, threshold: 2000 })).toBe(false);
    expect(isEraReady({ points: 5, threshold: 0 })).toBe(false);
  });

  test("makeEraState names the Era from its stage and sets the ready flag", () => {
    const state = makeEraState({ stageIndex: 2, points: 3000, threshold: 3000 });
    expect(state.name).toBe("Computing");
    expect(state.ready).toBe(true);
  });
});

describe("eraProgress", () => {
  test("the sample is building: 62 percent, 760 to go, and no other Era is named", () => {
    const era = eraProgress(SAMPLE_ERA);
    expect(era.percent).toBe(62);
    expect(era.pointsText).toBe("1,240 of 2,000 Era Points");
    expect(era.remaining).toBe(760);
    expect(era.status).toBe("building");
    expect(era.statusLabel).toBe("Building");
    expect(era.statusText).toBe("760 more to hit the goal");
    expect(era.statusText).not.toMatch(/day/i);
    expect(era.current).toBe("Electrification");
    expect(JSON.stringify(era)).not.toMatch(/Steam|Computing|Networks|Acceleration/);
  });

  test("the percentage never reads 100 until the threshold is met", () => {
    expect(eraProgress({ ...SAMPLE_ERA, points: 1999 }).percent).toBe(99);
    expect(eraProgress({ ...SAMPLE_ERA, points: 2000 }).percent).toBe(100);
  });

  test("a hit goal is READY TO ADVANCE and the owner advances; it never says a timer does", () => {
    const era = eraProgress({ ...SAMPLE_ERA, points: 2000 });
    expect(era.status).toBe("ready");
    expect(era.statusLabel).toBe("Ready to advance");
    expect(era.statusText).toContain("The owner advances the Era when they choose");
    expect(era.statusText).toContain("not happen on a timer");
  });

  test("the banner text is one short line", () => {
    expect(eraBannerText()).toBe("Electrification Era: 1,240 of 2,000 Era Points, 62%");
  });
});

describe("production community previews", () => {
  test("production with no preview flag exposes no Era or Show & Tell fixtures", () => {
    const previousNodeEnv = testEnv.NODE_ENV;
    const previousPreview = process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW;
    testEnv.NODE_ENV = "production";
    delete process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW;
    try {
      expect(eraBannerText()).toBe("No live Era yet");
      expect(pastSessions()).toEqual([]);
      expect(upcomingSessions()).toEqual([]);
      expect(findSession("session-1")).toBeUndefined();
    } finally {
      if (previousNodeEnv === undefined) delete testEnv.NODE_ENV;
      else testEnv.NODE_ENV = previousNodeEnv;
      if (previousPreview === undefined) delete process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW;
      else process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW = previousPreview;
    }
  });

  test("an explicit production preview flag keeps the sample Era and sessions available", () => {
    const previousNodeEnv = testEnv.NODE_ENV;
    const previousPreview = process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW;
    testEnv.NODE_ENV = "production";
    process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW = "1";
    try {
      expect(eraBannerText()).toContain("1,240 of 2,000");
      expect(pastSessions()).toHaveLength(3);
      expect(upcomingSessions()).toHaveLength(2);
      expect(findSession("session-1")?.status).toBe("past");
    } finally {
      if (previousNodeEnv === undefined) delete testEnv.NODE_ENV;
      else testEnv.NODE_ENV = previousNodeEnv;
      if (previousPreview === undefined) delete process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW;
      else process.env.NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW = previousPreview;
    }
  });
});

describe("Era Points from approved time", () => {
  test("one approved hour is one point, in whole points", () => {
    expect(eraPointsFromMinutes(0)).toBe(0);
    expect(eraPointsFromMinutes(59)).toBe(0);
    expect(eraPointsFromMinutes(60)).toBe(1);
    expect(eraPointsFromMinutes(1319)).toBe(21);
    expect(eraPointsFromMinutes(-30)).toBe(0);
  });
});

describe("Era copy", () => {
  test("the Era goal says Era Points, not approved hours, and names the owner", () => {
    const goal = GOALS.find((entry) => entry.id === "era-threshold");
    expect(goal?.text).toContain("Era Points");
    expect(goal?.text).not.toMatch(/approved hours/i);
    expect(goal?.text).toContain("the owner advances the Era");
    expect(goal?.unit).toBe("Era Points");
  });
});

describe("rankRows", () => {
  test("equal hours share a rank and the next rank is skipped", () => {
    const rows = rankRows([
      { handle: "c", hours: 5 },
      { handle: "a", hours: 9 },
      { handle: "b", hours: 5 },
      { handle: "d", hours: 2 },
    ]);
    expect(rows.map((row) => [row.handle, row.rank])).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 2],
      ["d", 4],
    ]);
    expect(rows.map((row) => row.tied)).toEqual([false, true, true, false]);
  });

  test("a three-way tie at the top", () => {
    expect(rankRows([{ handle: "x", hours: 4 }, { handle: "y", hours: 4 }, { handle: "z", hours: 4 }]).map((row) => row.rank)).toEqual([1, 1, 1]);
  });

  test("builders with no hours are left out, and an empty list is empty", () => {
    expect(rankRows([{ handle: "a", hours: 0 }])).toEqual([]);
    expect(rankRows([])).toEqual([]);
  });
});

describe("leaderboard", () => {
  // The hours themselves come from the nightly snapshot; these tests are the display rules only.
  test("the two windows are week and all, and an unknown one reads as the week", () => {
    expect(parseLeaderboardRange(undefined)).toBe("week");
    expect(parseLeaderboardRange("all")).toBe("all");
    expect(parseLeaderboardRange("week")).toBe("week");
    expect(parseLeaderboardRange("forever")).toBe("week");
    expect(parseLeaderboardRange(["all", "week"])).toBe("all");
  });

  test("the address leaves the default window out", () => {
    expect(leaderboardHref("week")).toBe("/dashboard/community/leaderboard");
    expect(leaderboardHref("all")).toBe("/dashboard/community/leaderboard?range=all");
  });

  test("depth is one metre for each approved hour", () => {
    expect(depthLabel("all", 96)).toBe("96 M");
    expect(depthLabel("week", 7)).toBe("7 M deeper");
    expect(depthLabel("week", 11.5)).toBe("11.5 M deeper");
  });

  test("the reviewer fulfilment fixtures never report fewer hours all time than in a week", () => {
    for (const builder of BUILDERS) {
      for (const track of TRACKS) expect(builder.allTime[track]).toBeGreaterThanOrEqual(builder.weekly[track]);
    }
  });

  test("a hidden person in the stored snapshot does not take a served place", () => {
    // The snapshot is written nightly; someone in it may have turned stats off since. The snapshot stores more rows
    // than are served precisely so the served list stays full.
    const stored = [
      { personId: "hidden", hours: 10 },
      { personId: "a", hours: 9 },
      { personId: "b", hours: 8 },
    ];
    const visible = new Map([["a", "Ada"], ["b", "Bo"]]);
    expect(visibleSnapshotRows(stored, visible, 2).map((row) => row.handle)).toEqual(["Ada", "Bo"]);
  });

  test("the served list is capped after hidden people are removed", () => {
    const stored = [
      { personId: "hidden", hours: 10 },
      { personId: "a", hours: 9 },
      { personId: "b", hours: 8 },
      { personId: "c", hours: 7 },
    ];
    const visible = new Map([["a", "Ada"], ["b", "Bo"], ["c", "Cy"]]);
    expect(visibleSnapshotRows(stored, visible, 2).map((row) => row.handle)).toEqual(["Ada", "Bo"]);
  });
});

describe("events", () => {
  const base = { startsAt: new Date("2027-03-10T18:00:00.000Z"), endsAt: new Date("2027-03-10T20:00:00.000Z"), stoppedAt: null } as const;
  const before = new Date("2027-03-09T12:00:00.000Z");
  const during = new Date("2027-03-10T19:00:00.000Z");
  const after = new Date("2027-03-11T12:00:00.000Z");

  test("an event is upcoming, then live, then ended", () => {
    expect(eventStatus(base, before)).toBe("upcoming");
    expect(eventStatus(base, during)).toBe("live");
    expect(eventStatus(base, after)).toBe("ended");
  });

  test("a stopped event reads as stopped whatever the clock says, and never takes an RSVP", () => {
    const stopped = { ...base, stoppedAt: new Date("2027-03-09T00:00:00.000Z") };
    expect(eventStatus(stopped, during)).toBe("stopped");
    expect(isRsvpOpen(stopped, during)).toBe(false);
    expect(EVENT_STATUS_LABELS.stopped).toBe("Stopped");
  });

  test("RSVP is open from the start until the end, and an event with no end stays open until stopped", () => {
    expect(isRsvpOpen(base, before)).toBe(true);
    expect(isRsvpOpen(base, during)).toBe(true);
    expect(isRsvpOpen(base, after)).toBe(false);
    const endless = { ...base, endsAt: null };
    expect(isRsvpOpen(endless, after)).toBe(true);
  });

  test("the count reads honestly at every number", () => {
    expect(rsvpCountText(0)).toBe("No builders going yet");
    expect(rsvpCountText(1)).toBe("1 builder going");
    expect(rsvpCountText(12)).toBe("12 builders going");
  });
});

describe("sessions", () => {
  test("past sessions run newest first and upcoming ones run in order", () => {
    expect(pastSessions().map((session) => session.number)).toEqual([3, 2, 1]);
    expect(upcomingSessions().map((session) => session.number)).toEqual([4, 5]);
  });

  test("an upcoming session lists no showcases", () => {
    expect(upcomingSessions().every((session) => session.showcases.length === 0)).toBe(true);
    expect(findSession("nope")).toBeUndefined();
    expect(SESSIONS.map((session) => session.id)).toContain("session-2");
  });
});

describe("goal figures", () => {
  test("rounds down so a goal is never shown complete early", () => {
    expect(goalPercent(1999, 2000)).toBe(99);
    expect(goalPercent(1240, 2000)).toBe(62);
    expect(goalPercent(2000, 2000)).toBe(100);
  });

  test("a whole-number percentage is not rounded down by floating point", () => {
    // 29 / 100 * 100 is 28.999999999999996 in binary floating point; the bar must still read 29%.
    expect(goalPercent(29, 100)).toBe(29);
    expect(goalPercent(57, 100)).toBe(57);
    expect(goalPercent(58, 100)).toBe(58);
  });

  test("is clamped and safe for a missing target or a bad figure", () => {
    expect(goalPercent(5000, 2000)).toBe(100);
    expect(goalPercent(-3, 10)).toBe(0);
    expect(goalPercent(4, 0)).toBe(0);
    expect(goalPercent(Number.NaN, 10)).toBe(0);
  });

  test("the words carry the staff-written figures, formatted for reading", () => {
    expect(goalValueText({ current: 1240, target: 2000 })).toBe("1,240 of 2,000");
    expect(goalValueText({ current: 3, target: 4 })).toBe("3 of 4");
  });
});


describe("Era point formatting", () => {
  test("keeps fractional approved-hour points readable", () => {
    expect(formatEraNumber(1.5)).toBe("1.5");
    expect(formatEraNumber(1.666)).toBe("1.67");
  });
});
