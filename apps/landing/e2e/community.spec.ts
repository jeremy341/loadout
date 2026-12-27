import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import {
  EVENT_STATUS_LABELS,
  eventStatus,
  isRsvpOpen,
  rsvpCountText,
  type EventWindow,
} from "../lib/platform/community";

// Community is one page: the Era, the shared goals when there are any, the events to come, the team's notes and the leaderboard.
// The old pages redirect to their part of it. Events, notes and goals are read from the database; the Era numbers are sample
// content, labelled on the sheet. Goal rows are entered in the reviewer desk and do not come from the local seed script. Local
// development opens without sign-in as the builder test account (see platform.spec.ts), so these tests need the same local
// Postgres and the event and news fixtures scripts/seed-community.ts writes.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  [390, 844],
  [1440, 900],
] as const;
const SCHEMES = ["dark", "light"] as const;
const SEED_HINT = "Community reads the database. Run scripts/seed-community.ts for event and news fixtures.";
const DAY_MS = 24 * 60 * 60 * 1000;
const HOME = "/dashboard/community";

const UPCOMING_EVENT = "Show and Tell";
const PAST_EVENT = "Tools that rescued a bad afternoon";
const database = new Client({ connectionString: process.env.DATABASE_URL });
const seeded = {
  eventId: "",
  news: [] as { id: string; title: string; body: string; author: string }[],
  goalCount: 0,
};

test.beforeAll(async () => {
  await database.connect();
  const event = await database.query<{ id: string }>(
    'SELECT "id" FROM "Event" WHERE "title" = $1 AND "stoppedAt" IS NULL ORDER BY "startsAt" LIMIT 1',
    [UPCOMING_EVENT],
  );
  const news = await database.query<{ id: string; title: string; body: string; authorHandle: string | null }>(
    'SELECT n."id", n."title", n."body", p."handle" AS "authorHandle" FROM "News" n LEFT JOIN "Person" p ON p."id" = n."authorId" AND p."bannedAt" IS NULL ORDER BY n."publishedAt" DESC, n."id" DESC LIMIT 50',
  );
  const goals = await database.query<{ count: string }>('SELECT COUNT(*) AS "count" FROM "CommunityGoal" WHERE "key" <> $1', ["era-threshold"]);
  seeded.eventId = event.rows[0]?.id ?? "";
  seeded.news = news.rows.map((row) => ({ id: row.id, title: row.title, body: row.body, author: row.authorHandle ? `By ${row.authorHandle}` : "Team note" }));
  seeded.goalCount = Number(goals.rows[0]?.count ?? 0);
});

test.afterAll(async () => {
  await database.end();
});

async function setTheme(page: Page, width: number, height: number, scheme: (typeof SCHEMES)[number]) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
  await page.addInitScript((theme) => localStorage.setItem("loadout-theme", theme), scheme);
}

async function open(page: Page, path = HOME) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: "Community" })).toBeVisible({ timeout: 30000 });
}

test("Community is one page: the Era first, then events, news and the leaderboard, with no tabs", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("navigation", { name: "Community", exact: true })).toHaveCount(0);
  const parts = ["This Era", ...(seeded.goalCount > 0 ? ["Shared goals"] : []), "Events", "News", "Leaderboard"];
  await expect(page.locator("#platform-main").getByRole("heading", { level: 2 })).toHaveText(parts);
  // At most one filled button: the RSVP of the first event the builder has not joined.
  expect(await page.locator('#platform-main [data-variant="primary"]').count()).toBeLessThanOrEqual(1);
  // Only the Era is a sheet of paper.
  await expect(page.locator("#platform-main .pf-paper")).toHaveCount(1);

  const era = page.locator(".cm-hero");
  await expect(era).toHaveClass(/\bpf-paper\b/);
  await expect(era.locator(".cm-hero-name")).toHaveText("Electrification");
  await expect(era).toContainText("Sample preview");
  await expect(era).toContainText("of 2,000 Era Points");
  await expect(era).toContainText("760 more to hit the goal");
  // Sample totals carry no real "your part" figure.
  await expect(era.locator(".cm-hero-yours")).toHaveCount(0);
  // The Eras before and after are a surprise: neither is named, and no stage count gives the number away.
  await expect(era).not.toContainText(/Steam|Computing|Networks|Acceleration|Stage \d|days|minimum/);
  const bar = era.getByRole("progressbar", { name: "Electrification Era Points toward the threshold" });
  await expect(bar).toHaveAttribute("aria-valuemax", "2000");
  await expect(bar).toHaveAttribute("aria-valuenow", "1240");
  await expect(bar).toHaveAttribute("aria-valuetext", "1,240 of 2,000 Era Points, 62%");
  await expect(era.getByRole("link", { name: "How Eras work" })).toHaveAttribute("href", "/docs/eras");
  await expect(page.getByText(/peer (score|review)/i)).toHaveCount(0);
});

test("the old addresses redirect to their part of the page, and Suggestions to Ideas", async ({ page, request }) => {
  const moved: [string, RegExp][] = [
    ["/goals", /\/dashboard\/community#goals$/],
    ["/events", /\/dashboard\/community#events$/],
    ["/events/some-event", /\/dashboard\/community#event-some-event$/],
    ["/show-and-tell", /\/dashboard\/community#events$/],
    ["/show-and-tell/session-2", /\/dashboard\/community#events$/],
    ["/news", /\/dashboard\/community#news$/],
    ["/news/some-note", /\/dashboard\/community#news-some-note$/],
    ["/leaderboard", /\/dashboard\/community#leaderboard$/],
    ["/leaderboard?range=all", /\/dashboard\/community\?range=all#leaderboard$/],
    ["/ideas", /\/dashboard\/ideas$/],
    ["/ideas/parts-checklist", /\/dashboard\/ideas$/],
  ];
  for (const [path, location] of moved) {
    const response = await request.get(HOME + path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(308);
    expect(response.headers().location, path).toMatch(location);
  }
  await open(page, `${HOME}/events`);
  await expect(page).toHaveURL(/\/dashboard\/community#events$/);
  await expect(page.locator("#events")).toBeVisible();
});

test("an event's row is the whole event, and its RSVP takes a place and gives it back", async ({ page }) => {
  expect(seeded.eventId, SEED_HINT).not.toBe("");
  await open(page);
  const row = page.locator(`#event-${seeded.eventId}`);
  await expect(row.getByRole("heading", { level: 3, name: UPCOMING_EVENT })).toBeVisible();
  await expect(row).toContainText("Show & Tell");
  await expect(row).toContainText("UTC");
  await expect(row.locator(".cm-count")).toHaveText("2 builders going");
  // Ended events are not listed.
  await expect(page.locator("#events")).not.toContainText(PAST_EVENT);

  const rsvp = row.getByRole("button", { name: /RSVP — you are not going/ });
  await expect(rsvp).toBeEnabled();
  try {
    await rsvp.click();
    await expect(row.getByRole("button", { name: /RSVP — you are going/ })).toBeEnabled({ timeout: 15000 });
    await expect(row.locator(".cm-count")).toHaveText("3 builders going");
  } finally {
    // A failed press must not leave the one test account RSVP'd for the rest of the run or the next one.
    await open(page);
    const going = row.getByRole("button", { name: /RSVP — you are going/ });
    if (await going.count()) {
      await going.click();
      await expect(row.getByRole("button", { name: /RSVP — you are not going/ })).toBeEnabled({ timeout: 15000 });
    }
  }
});

test("a stopped event is not listed", async ({ page }) => {
  const stamp = Date.now();
  const id = `e2e-stopped-${stamp}`;
  const title = `E2E stopped event ${stamp}`;
  const startsAt = new Date(stamp + 20 * DAY_MS);
  // A future event, so it would be listed if it were not stopped.
  await database.query(
    'INSERT INTO "Event" ("id", "title", "body", "startsAt", "endsAt", "kind", "stoppedAt") VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [id, title, "Written by the Community browser test and removed when it finishes.", startsAt, new Date(startsAt.getTime() + 2 * 60 * 60 * 1000), "show_and_tell", new Date(stamp - 60 * 60 * 1000)],
  );
  try {
    await open(page);
    await expect(page.getByText(title)).toHaveCount(0);
    await expect(page.locator(`#event-${id}`)).toHaveCount(0);
  } finally {
    await database.query('DELETE FROM "Event" WHERE "id" = $1', [id]);
  }
});

test("news is read where it is listed: newest first, each note in full with its day and author", async ({ page }) => {
  expect(seeded.news.length, SEED_HINT).toBeGreaterThan(0);
  await open(page);
  const notes = page.locator(".cm-news > li");
  await expect(notes).toHaveCount(seeded.news.length);
  await expect(page.locator("#news h3")).toHaveText(seeded.news.map((note) => note.title));
  const first = page.locator(`#news-${seeded.news[0]!.id}`);
  await expect(first.locator("time")).toHaveText(/^\d{1,2} [A-Za-z]+ \d{4}$/);
  await expect(first.locator(".cm-when")).toContainText(seeded.news[0]!.author);
  await expect(first.locator(".cm-news-body")).toHaveText(seeded.news[0]!.body.split(/\n\s*\n/).filter((text) => text.trim() !== ""));
  // Three are open; any older ones wait under "Earlier notes".
  await expect(page.locator("#news details")).toHaveCount(seeded.news.length > 3 ? 1 : 0);
});

test("the leaderboard switches range from the address and shows a table or the way onto it", async ({ page }) => {
  await open(page);
  const board = page.locator("#leaderboard");
  const ranges = board.getByRole("navigation", { name: "Choose a range" }).getByRole("link");
  await expect(ranges).toHaveText(["This week", "All time"]);
  await expect(ranges.first()).toHaveAttribute("aria-current", "page");
  const rows = board.locator(".cm-leader tbody tr");
  if ((await rows.count()) === 0) {
    await expect(board).toContainText("No builder is on this board yet.");
    await expect(board.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/dashboard/settings");
  } else {
    await expect(board.locator("caption")).toHaveText("This week, by Hackatime hours");
    await expect(board.locator(".cm-note")).toHaveText(/^As of (the snapshot for \d{4}-\d{2}-\d{2}|the first snapshot)\. Only builders who turned stats on in Settings appear\.$/);
  }
  await expect(board.getByText(/\bOre\b/)).toHaveCount(0);

  await ranges.filter({ hasText: "All time" }).click();
  await expect(page).toHaveURL(/\/dashboard\/community\?range=all#leaderboard$/);
  await expect(ranges.filter({ hasText: "All time" })).toHaveAttribute("aria-current", "page");
  // Unknown values show the default view.
  await open(page, `${HOME}?range=forever`);
  await expect(ranges.first()).toHaveAttribute("aria-current", "page");
});

test("shared goals appear only when there is one, and never repeat the Era meter's goal", async ({ page }) => {
  await open(page, `${HOME}#goals`);
  const goals = page.locator("#goals");
  if (seeded.goalCount === 0) {
    await expect(goals).toHaveCount(0);
  } else {
    await expect(goals.getByRole("progressbar")).toHaveCount(seeded.goalCount);
    await expect(goals.getByRole("progressbar").first()).toHaveAttribute("aria-valuetext", /^[\d,]+ of [\d,]+, \d+%$/);
  }
  await expect(page.getByText("Meet the Era threshold")).toHaveCount(0);
});

test("Community is in the main navigation, and its link is current", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const current = page.getByRole("navigation", { name: "Participant" }).locator('a[aria-current="page"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveText("Community");
});

test("Community links to no chat and carries no comment form", async ({ page }) => {
  await open(page);
  await expect(page.locator('#platform-main a[href*="slack"]')).toHaveCount(0);
  await expect(page.locator("#platform-main :is(textarea, input[type='text'])")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /comment|chat|message|reply/i })).toHaveCount(0);
});

for (const width of [320, 375, 390]) {
  test(`Community does not scroll sideways at ${width}px`, async ({ page }) => {
    await setTheme(page, width, 844, "dark");
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

for (const [width, height] of VIEWPORTS) {
  for (const scheme of SCHEMES) {
    test(`Community has no WCAG 2.2 AA violations at ${width}px, ${scheme}`, async ({ page }) => {
      await setTheme(page, width, height, scheme);
      await open(page);
      const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
    });
  }
}

// ---- Deterministic edge cases ----
// The RSVP boundary is checked against the pure rules with an injected `now`, because the page reads the server clock and there
// is no test hook or query parameter that can move it.

test.describe("RSVP closes at the event's end boundary", () => {
  const startsAt = new Date("2026-06-01T10:00:00.000Z");
  const endsAt = new Date("2026-06-01T12:00:00.000Z");
  const eventWindow: EventWindow = { startsAt, endsAt, stoppedAt: null };

  test("a millisecond before the end the event is live and RSVP is open", () => {
    const now = new Date(endsAt.getTime() - 1);
    expect(eventStatus(eventWindow, now)).toBe("live");
    expect(EVENT_STATUS_LABELS[eventStatus(eventWindow, now)]).toBe("Happens now");
    expect(isRsvpOpen(eventWindow, now)).toBe(true);
  });

  // The rule uses a strictly-greater-than comparison, so the end instant itself still takes a place.
  test("at the exact end the event is still live and RSVP is still open", () => {
    expect(eventStatus(eventWindow, endsAt)).toBe("live");
    expect(isRsvpOpen(eventWindow, endsAt)).toBe(true);
  });

  test("a millisecond after the end the event is ended and RSVP is closed", () => {
    const now = new Date(endsAt.getTime() + 1);
    expect(eventStatus(eventWindow, now)).toBe("ended");
    expect(EVENT_STATUS_LABELS[eventStatus(eventWindow, now)]).toBe("Ended");
    expect(isRsvpOpen(eventWindow, now)).toBe(false);
  });

  test("a stopped event takes no RSVP even inside its own window", () => {
    const stopped: EventWindow = { startsAt, endsAt, stoppedAt: new Date("2026-06-01T09:00:00.000Z") };
    expect(eventStatus(stopped, startsAt)).toBe("stopped");
    expect(EVENT_STATUS_LABELS[eventStatus(stopped, startsAt)]).toBe("Stopped");
    expect(isRsvpOpen(stopped, startsAt)).toBe(false);
  });

  test("an event with no end keeps taking RSVPs long after it started", () => {
    const openEnded: EventWindow = { startsAt, endsAt: null, stoppedAt: null };
    const now = new Date("2027-06-01T12:00:00.000Z");
    expect(eventStatus(openEnded, now)).toBe("live");
    expect(isRsvpOpen(openEnded, now)).toBe(true);
  });

  test("an upcoming event takes RSVPs before it starts", () => {
    const now = new Date(startsAt.getTime() - 1);
    expect(eventStatus(eventWindow, now)).toBe("upcoming");
    expect(EVENT_STATUS_LABELS[eventStatus(eventWindow, now)]).toBe("Upcoming");
    expect(isRsvpOpen(eventWindow, now)).toBe(true);
  });

  test("the attendance count says none, one and many in full", () => {
    expect(rsvpCountText(0)).toBe("No builders going yet");
    expect(rsvpCountText(1)).toBe("1 builder going");
    expect(rsvpCountText(2)).toBe("2 builders going");
    expect(rsvpCountText(1234)).toBe("1,234 builders going");
  });
});
