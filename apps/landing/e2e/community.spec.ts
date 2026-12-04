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

// The Community section of the participant platform, as redesigned. This Era holds the Era, the next team event (Next up),
// the shared goals and the two latest notes. Events holds the team's real events, then a Show & Tell section of sample sessions.
// Leaderboard is real data. Suggestions is the sample board. Four tabs sit on every page and mark the page's own tab.
// Events, notes and goals are read from the database; the Era numbers, the suggestions and the sessions are sample content.
// Local development opens without sign-in as the builder test account (see platform.spec.ts), so these tests need the same
// local Postgres and the rows scripts/seed-community.ts writes.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const VIEWPORTS = [
  [390, 844],
  [1440, 900],
] as const;
const SCHEMES = ["dark", "light"] as const;
const SAMPLE_NOTE = "Sample Era numbers, suggestions and sessions. Closed beta.";
const SEED_HINT = "Community reads the database. Run scripts/seed-community.ts first.";
const DAY_MS = 24 * 60 * 60 * 1000;

// The four tabs, in order, with the address each one opens.
const TABS = [
  { label: "This Era", href: "/dashboard/community" },
  { label: "Events", href: "/dashboard/community/events" },
  { label: "Leaderboard", href: "/dashboard/community/leaderboard" },
  { label: "Suggestions", href: "/dashboard/community/ideas" },
] as const;
type Tab = (typeof TABS)[number]["label"];
const TAB_LABELS = TABS.map((tab) => tab.label);

// The seeded rows the detail pages open. Read once before the tests, so the pages under test are the rows the lists show.
const UPCOMING_EVENT = "Show and Tell";
const PAST_EVENT = "Tools that rescued a bad afternoon";
const database = new Client({ connectionString: process.env.DATABASE_URL });
const seeded = {
  eventId: "",
  pastEventId: "",
  newsId: "",
  newsTitles: [] as string[],
  newsAuthors: [] as string[],
  newsBodies: [] as string[],
  newsCount: 0,
  goalCount: 0,
};

// Every Community page the tests visit. `needs` names the seeded row the address carries, so a missing row is a skip with its reason.
type Route = { name: string; path: () => string; tab: Tab; needs?: "event" | "pastEvent" | "news" };
const ROUTES: readonly Route[] = [
  { name: "This Era", path: () => "/dashboard/community", tab: "This Era" },
  { name: "News", path: () => "/dashboard/community/news", tab: "This Era" },
  { name: "News note", path: () => `/dashboard/community/news/${seeded.newsId}`, tab: "This Era", needs: "news" },
  { name: "Events", path: () => "/dashboard/community/events", tab: "Events" },
  { name: "Event", path: () => `/dashboard/community/events/${seeded.eventId}`, tab: "Events", needs: "event" },
  { name: "Past event", path: () => `/dashboard/community/events/${seeded.pastEventId}`, tab: "Events", needs: "pastEvent" },
  { name: "Show & Tell session", path: () => "/dashboard/community/show-and-tell/session-2", tab: "Events" },
  { name: "Next Show & Tell session", path: () => "/dashboard/community/show-and-tell/next-session", tab: "Events" },
  { name: "Leaderboard", path: () => "/dashboard/community/leaderboard", tab: "Leaderboard" },
  { name: "Leaderboard, all time", path: () => "/dashboard/community/leaderboard?range=all", tab: "Leaderboard" },
  { name: "Suggestions", path: () => "/dashboard/community/ideas", tab: "Suggestions" },
  { name: "Suggestion", path: () => "/dashboard/community/ideas/parts-checklist", tab: "Suggestions" },
  { name: "Suggestion with a team reply", path: () => "/dashboard/community/ideas/peer-scores", tab: "Suggestions" },
];

function missingRow(route: Route): string | null {
  if (route.needs === "event" && !seeded.eventId) return SEED_HINT;
  if (route.needs === "pastEvent" && !seeded.pastEventId) return SEED_HINT;
  if (route.needs === "news" && !seeded.newsId) return SEED_HINT;
  return null;
}

test.beforeAll(async () => {
  await database.connect();
  const event = await database.query<{ id: string }>(
    'SELECT "id" FROM "Event" WHERE "title" = $1 AND "stoppedAt" IS NULL ORDER BY "startsAt" LIMIT 1',
    [UPCOMING_EVENT],
  );
  const past = await database.query<{ id: string }>(
    'SELECT "id" FROM "Event" WHERE "title" = $1 AND "stoppedAt" IS NULL ORDER BY "startsAt" LIMIT 1',
    [PAST_EVENT],
  );
  const news = await database.query<{ id: string; title: string; body: string; authorHandle: string | null }>(
    'SELECT n."id", n."title", n."body", p."handle" AS "authorHandle" FROM "News" n LEFT JOIN "Person" p ON p."id" = n."authorId" AND p."bannedAt" IS NULL ORDER BY n."publishedAt" DESC, n."id" DESC',
  );
  const goals = await database.query<{ count: string }>('SELECT COUNT(*) AS "count" FROM "CommunityGoal"');
  seeded.eventId = event.rows[0]?.id ?? "";
  seeded.pastEventId = past.rows[0]?.id ?? "";
  seeded.newsId = news.rows[0]?.id ?? "";
  seeded.newsTitles = news.rows.map((row) => row.title);
  seeded.newsAuthors = news.rows.map((row) => row.authorHandle ? `By ${row.authorHandle}` : "Team note");
  seeded.newsBodies = news.rows.map((row) => row.body);
  seeded.newsCount = news.rows.length;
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

// The row of Community tabs. The sidebar's own "Community" link is not in this navigation.
function communityTabs(page: Page) {
  return page.getByRole("navigation", { name: "Community", exact: true }).getByRole("link");
}

test("This Era has the four tabs, the Era, Next up, the shared goals and the two latest notes, with no counters or section cards", async ({ page }) => {
  await page.goto("/dashboard/community");
  // The heading is visible and comes before the tab row.
  await expect(page.getByRole("heading", { level: 1, name: "Community" })).toBeVisible({ timeout: 30000 });
  const tabs = communityTabs(page);
  await expect(tabs).toHaveText(TAB_LABELS, { timeout: 30000 });
  const hrefs = await tabs.evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(hrefs).toEqual(TABS.map((tab) => tab.href));
  await expect(tabs.first()).toHaveAttribute("aria-current", "page");
  // The sections are the page itself: no card navigation, and no counters on This Era.
  await expect(page.getByRole("navigation", { name: "Community sections" })).toHaveCount(0);
  await expect(page.locator(".cm-stats")).toHaveCount(0);

  // The Era is the centrepiece: its heading, the current Era and stage, the points against the one threshold, the days against the
  // 14-day minimum, and the owner-confirms line. Sample numbers, labelled once by one quiet line under the title.
  const era = page.locator(".cm-hero");
  await expect(page.getByRole("heading", { level: 2, name: "Community Era" })).toBeVisible();
  await expect(era.locator(".cm-hero-name")).toHaveText("Electrification");
  await expect(era).toHaveClass(/\bpf-paper\b/);
  await expect(era.locator(".pf-paper")).toHaveCount(0);
  await expect(era).toContainText("Stage 2 of 5");
  await expect(era).toContainText("1,240");
  await expect(era).toContainText("of 2,000 Era Points");
  await expect(era).toContainText("62%");
  await expect(era).toContainText("9 of 14 minimum");
  await expect(era).toContainText("The owner confirms the advance");
  // The bar is a progressbar with a text alternative; the days indicator is another.
  const bar = era.getByRole("progressbar", { name: "Electrification Era Points toward the threshold" });
  await expect(bar).toHaveAttribute("aria-valuemin", "0");
  await expect(bar).toHaveAttribute("aria-valuemax", "2000");
  await expect(bar).toHaveAttribute("aria-valuenow", "1240");
  await expect(bar).toHaveAttribute("aria-valuetext", "1,240 of 2,000 Era Points, 62%");
  await expect(era.getByRole("progressbar", { name: "Days this Era has been open" })).toHaveAttribute("aria-valuenow", "9");
  // Previous, current and next stage.
  const stages = era.getByRole("list", { name: "Era sequence: previous, current and next" }).getByRole("listitem");
  await expect(stages).toHaveCount(3);
  await expect(stages.nth(0)).toContainText("Steam");
  await expect(stages.nth(1)).toHaveAttribute("aria-current", "step");
  await expect(stages.nth(2)).toContainText("Computing");
  // The page order: the Era, Next up, Shared goals, News. Nothing else is a section heading.
  await expect(page.locator("main").getByRole("heading", { level: 2 })).toHaveText(["Community Era", "Next up", "Shared goals", "News"]);
  await expect(page.getByText("More in Community")).toHaveCount(0);
  await expect(page.locator(".cm-mini")).toHaveCount(0);
  // No peer scores; the one sample label is a single short line, not a box above every tab.
  await expect(page.getByText(/peer (score|review)/i)).toHaveCount(0);
  await expect(page.locator(".cm-staging")).toHaveText(SAMPLE_NOTE);
  await expect(page.getByText("Sample data.")).toHaveCount(0);
  // How points and the bonus work is in the documentation, one link away.
  await expect(page.getByRole("link", { name: "How Eras work" })).toHaveAttribute("href", "/docs/eras");

  // Next up: the soonest team event with its time in UTC, the count of builders going (never who) and the RSVP control.
  const next = page.locator(".cm-era-next");
  await expect(next.getByRole("heading", { level: 2, name: "Next up" })).toBeVisible();
  if (seeded.eventId) {
    await expect(next.locator("h3 a")).toHaveText(UPCOMING_EVENT);
    await expect(next.locator("h3 a")).toHaveAttribute("href", `/dashboard/community/events/${seeded.eventId}`);
    await expect(next).toContainText("UTC");
    await expect(next.getByRole("button", { name: /RSVP/ })).toHaveCount(1);
  } else {
    await expect(next).toContainText("No team event is planned yet.");
  }

  // Shared goals sit under Next up, with their own anchor so the old goals address lands on them.
  await expect(page.locator("#goals").getByRole("heading", { level: 2, name: "Shared goals" })).toBeVisible();

  // The latest two notes, and a link to all of them.
  await expect(page.locator(".cm-era-news .cm-news > li")).toHaveCount(Math.min(2, seeded.newsCount));
  await expect(page.getByRole("link", { name: "All news" })).toHaveAttribute("href", "/dashboard/community/news");
});

test("exactly the four Community tabs, and the right one is current on every page, detail pages included", async ({ page }) => {
  const missing = ROUTES.map(missingRow).find((reason) => reason !== null);
  test.skip(missing !== undefined, missing ?? "");
  for (const route of ROUTES) {
    await page.goto(route.path());
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached({ timeout: 30000 });
    const tabs = communityTabs(page);
    await expect(tabs, route.name).toHaveText(TAB_LABELS, { timeout: 30000 });
    await expect(page.getByRole("navigation", { name: "Community", exact: true }).locator('[aria-current="page"]'), route.name).toHaveText([route.tab]);
  }
});

test("the two removed addresses redirect: goals to This Era's shared goals, Show & Tell to the Show & Tell section", async ({ page, request }) => {
  const goals = await request.get("/dashboard/community/goals", { maxRedirects: 0 });
  expect(goals.status()).toBe(308);
  expect(goals.headers().location).toMatch(/\/dashboard\/community#goals$/);
  const showTell = await request.get("/dashboard/community/show-and-tell", { maxRedirects: 0 });
  expect(showTell.status()).toBe(308);
  expect(showTell.headers().location).toMatch(/\/dashboard\/community\/events#show-and-tell$/);

  await page.goto("/dashboard/community/goals");
  await expect(page).toHaveURL(/\/dashboard\/community#goals$/, { timeout: 30000 });
  await expect(page.locator("#goals")).toBeVisible();
  await page.goto("/dashboard/community/show-and-tell");
  await expect(page).toHaveURL(/\/dashboard\/community\/events#show-and-tell$/, { timeout: 30000 });
  await expect(page.locator("#show-and-tell")).toBeVisible();
});

test("Events lists the team's events with real RSVPs, and a press takes the place back", async ({ page }) => {
  test.skip(!seeded.eventId, SEED_HINT);
  await page.goto("/dashboard/community/events");
  await expect(page.getByRole("heading", { level: 1, name: "Events" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("navigation", { name: "Community", exact: true }).locator('[aria-current="page"]')).toHaveText(["Events"]);
  await expect(page.getByText("RSVP saves your place. You can take it back until the event ends.")).toBeVisible();
  // No counters above the list: Planned and Past are section headings, not figures.
  await expect(page.locator(".cm-stats, .pf-z-stats")).toHaveCount(0);

  // Team events come first: planned, then past. Each title is a link to its own page.
  const team = page.locator('section[aria-labelledby="team-events-heading"]');
  await expect(team.locator(".cm-event-title")).toHaveText([UPCOMING_EVENT, PAST_EVENT]);
  await expect(team.getByRole("heading", { level: 3, name: "Planned" })).toBeVisible();
  await expect(team.getByRole("heading", { level: 3, name: "Past" })).toBeVisible();

  // The past event carries no RSVP control at all: ended events close by their date, and the page says who went.
  const past = page.locator(".cm-event").filter({ hasText: PAST_EVENT });
  await expect(past).toHaveCount(1);
  await expect(past.locator(".cm-kicker")).toContainText("Ended");
  await expect(past.getByRole("button", { name: /RSVP/ })).toHaveCount(0);
  await expect(past.locator(".cm-count")).toContainText(/builder(s)? going|No builders going yet/);
  await expect(page.getByRole("button", { name: /RSVP/ })).toHaveCount(1);

  // The upcoming event's RSVP is open: the button is enabled while the builder is not going.
  const rsvp = page.getByRole("button", { name: /RSVP — you are not going/ });
  await expect(rsvp).toBeEnabled();
  await expect(page.getByText("2 builders going")).toBeVisible();
  try {
    await rsvp.click();
    await expect(page.getByRole("button", { name: /RSVP — you are going/ })).toBeEnabled({ timeout: 15000 });
    await expect(page.getByText("3 builders going").first()).toBeVisible();
  } finally {
    // A failed press must not leave the one test account RSVP'd for the rest of the run or the next one.
    await page.goto("/dashboard/community/events");
    const going = page.getByRole("button", { name: /RSVP — you are going/ });
    if (await going.count()) {
      await going.click();
      await expect(page.getByRole("button", { name: /RSVP — you are not going/ })).toBeEnabled({ timeout: 15000 });
    }
  }
});

test("an event opens from its title with its facts, and its RSVP takes and gives back on its own page", async ({ page }) => {
  test.skip(!seeded.eventId, SEED_HINT);
  await page.goto("/dashboard/community/events");
  await page.locator(".cm-event-title a", { hasText: UPCOMING_EVENT }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/community/events/${seeded.eventId}$`), { timeout: 30000 });
  await expect(page.getByRole("heading", { level: 1, name: UPCOMING_EVENT })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Community", exact: true }).locator('[aria-current="page"]')).toHaveText(["Events"]);
  await expect(page.getByText(/Show & Tell, (Upcoming|Happens now)/)).toBeVisible();
  await expect(page.locator(".cm-facts")).toContainText("UTC");
  await expect(page.locator(".cm-event-sheet p").first()).toHaveText(/\S/);
  await expect(page.getByText("2 builders going")).toBeVisible();

  const rsvp = page.getByRole("button", { name: /RSVP — you are not going/ });
  await expect(rsvp).toBeEnabled();
  try {
    await rsvp.click();
    await expect(page.getByRole("button", { name: /RSVP — you are going/ })).toBeEnabled({ timeout: 15000 });
    await expect(page.getByText("3 builders going").first()).toBeVisible();
  } finally {
    await page.goto(`/dashboard/community/events/${seeded.eventId}`);
    const going = page.getByRole("button", { name: /RSVP — you are going/ });
    if (await going.count()) {
      await going.click();
      await expect(page.getByRole("button", { name: /RSVP — you are not going/ })).toBeEnabled({ timeout: 15000 });
    }
  }

  await page.getByRole("link", { name: "Back to Events" }).click();
  await expect(page).toHaveURL(/\/dashboard\/community\/events$/);
});

test("an ended event's page says RSVP is closed and offers no control", async ({ page }) => {
  test.skip(!seeded.pastEventId, SEED_HINT);
  await page.goto(`/dashboard/community/events/${seeded.pastEventId}`);
  await expect(page.getByRole("heading", { level: 1, name: PAST_EVENT })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/Show & Tell, Ended/)).toBeVisible();
  await expect(page.getByText("This event has ended, so RSVP is closed.")).toBeVisible();
  await expect(page.getByRole("button", { name: /RSVP/ })).toHaveCount(0);
  await expect(page.locator(".cm-facts")).toContainText("UTC");
});

test("a stopped event is a 404 and is listed nowhere on Community", async ({ page }) => {
  const stamp = Date.now();
  const id = `e2e-stopped-${stamp}`;
  const title = `E2E stopped event ${stamp}`;
  const startsAt = new Date(stamp + 20 * DAY_MS);
  // A future event, so it would be listed as Next up and under Planned if it were not stopped.
  await database.query(
    'INSERT INTO "Event" ("id", "title", "body", "startsAt", "endsAt", "kind", "stoppedAt") VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [id, title, "Written by the Community browser test and removed when it finishes.", startsAt, new Date(startsAt.getTime() + 2 * 60 * 60 * 1000), "show_and_tell", new Date(stamp - 60 * 60 * 1000)],
  );
  try {
    const response = await page.goto(`/dashboard/community/events/${id}`);
    expect(response?.status()).toBe(404);
    for (const path of ["/dashboard/community", "/dashboard/community/events"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30000 });
      await expect(page.getByText(title), path).toHaveCount(0);
      await expect(page.locator(`a[href$="/events/${id}"]`), path).toHaveCount(0);
    }
  } finally {
    await database.query('DELETE FROM "Event" WHERE "id" = $1', [id]);
  }
});

test("an unknown event, news note, session or suggestion is a 404", async ({ page }) => {
  for (const path of [
    "/dashboard/community/events/not-an-event",
    "/dashboard/community/news/not-a-note",
    "/dashboard/community/show-and-tell/not-a-session",
    "/dashboard/community/ideas/not-an-idea",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
});

test("Show & Tell is a section of Events: sample sessions, sign-up disabled, and the sample note only in that section", async ({ page }) => {
  await page.goto("/dashboard/community/events#show-and-tell");
  const section = page.locator("#show-and-tell");
  await expect(section.getByRole("heading", { level: 2, name: "Show & Tell" })).toBeVisible({ timeout: 30000 });
  await expect(section.getByText("Next session: date to be announced.")).toBeVisible();
  await expect(section.getByRole("button", { name: "Offer a showcase" })).toBeDisabled();
  await expect(section.getByText("Showcase sign-up opens with the community release. Nothing here is saved.")).toBeVisible();
  await expect(section.locator("h3")).toHaveText(["Upcoming", "Past sessions"]);
  await expect(section.locator(".cm-session")).toHaveCount(5);
  await expect(section.locator(".cm-staging")).toHaveText(SAMPLE_NOTE);
  await expect(section.getByRole("button", { name: /RSVP/ })).toHaveCount(0);
  // The real team events above never carry the sample note.
  await expect(page.locator('section[aria-labelledby="team-events-heading"] .cm-staging')).toHaveCount(0);

  // A past session opens its page, which is also a sample and says so; its back link returns to the section.
  await section.getByRole("link", { name: "Tools that rescued a bad afternoon" }).click();
  await expect(page).toHaveURL(/\/dashboard\/community\/show-and-tell\/session-3$/);
  await expect(page.getByRole("heading", { level: 1, name: /Session 3/ })).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".cm-showcases > li")).toHaveCount(2);
  await expect(page.locator(".cm-staging")).toHaveText(SAMPLE_NOTE);
  await expect(page.getByRole("navigation", { name: "Community", exact: true }).locator('[aria-current="page"]')).toHaveText(["Events"]);
  await page.getByRole("link", { name: "Back to Show & Tell" }).click();
  await expect(page).toHaveURL(/\/dashboard\/community\/events#show-and-tell$/);

  // An upcoming session names no date and lists no showcases.
  await page.goto("/dashboard/community/show-and-tell/next-session");
  await expect(page.getByText("To be announced")).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("No showcases are listed yet.")).toBeVisible();
});

test("news lists the notes newest first with their dates, and a note opens in full", async ({ page }) => {
  test.skip(seeded.newsCount === 0, SEED_HINT);
  await page.goto("/dashboard/community/news");
  const notes = page.locator(".cm-news > li");
  await expect(notes).toHaveCount(seeded.newsCount, { timeout: 30000 });
  await expect(page.locator(".cm-news").getByRole("heading", { level: 2 })).toHaveText(seeded.newsTitles);
  // Newest first: the timestamps on the page fall in order, and each one is written out in words beside the title.
  const stamps = await page.locator(".cm-news time").evaluateAll((items) => items.map((item) => item.getAttribute("datetime") ?? ""));
  expect(stamps).toHaveLength(seeded.newsCount);
  expect([...stamps].sort().reverse()).toEqual(stamps);
  for (const text of await page.locator(".cm-news time").allTextContents()) expect(text).toMatch(/^\d{1,2} [A-Za-z]+ \d{4}$/);
  await expect(page.locator(".cm-stats")).toHaveCount(0);
  await expect(page.locator(".cm-news .cm-when")).toHaveText(seeded.newsAuthors);

  // The first note opens in full, with its date and author, and a link back.
  await page.locator(".cm-news").getByRole("link", { name: seeded.newsTitles[0] }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/community/news/${seeded.newsId}$`), { timeout: 30000 });
  await expect(page.getByRole("heading", { level: 1, name: seeded.newsTitles[0] })).toBeVisible();
  await expect(page.locator("article time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
  await expect(page.locator("article .cm-when")).toContainText(seeded.newsAuthors[0]);
  await expect(page.locator("article p:not(.cm-when)")).toHaveText(seeded.newsBodies[0].split(/\n\s*\n/).filter((text) => text.trim() !== ""));
  await expect(page.getByRole("link", { name: "Back to News" })).toHaveAttribute("href", "/dashboard/community/news");
});

test("the leaderboard ranks the seed from the nightly snapshot, from the address", async ({ page }) => {
  await page.goto("/dashboard/community/leaderboard");
  await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeAttached({ timeout: 30000 });
  const ranges = page.getByRole("navigation", { name: "Choose a range" }).getByRole("link");
  await expect(ranges).toHaveText(["This week", "All time"]);
  await expect(ranges.first()).toHaveAttribute("aria-current", "page");
  // The snapshot line, or the honest empty state when no builder is on the board yet.
  const rows = page.locator(".cm-leader tbody tr");
  if ((await rows.count()) === 0) {
    await expect(page.getByText(/No builder has approved hours here yet/)).toBeVisible();
  } else {
    await expect(page.getByText(/As of the (first )?snapshot/)).toBeVisible();
  }
  // The track filter is gone with the fixture board: the snapshot has no per-track rows.
  await expect(page.getByRole("navigation", { name: "Filter by track" })).toHaveCount(0);
  await expect(page.locator("main").getByText(/\bOre\b/)).toHaveCount(0);

  await page.getByRole("navigation", { name: "Choose a range" }).getByRole("link", { name: "All time" }).click();
  await expect(page).toHaveURL(/\/dashboard\/community\/leaderboard\?range=all$/);
  await expect(ranges.filter({ hasText: "All time" })).toHaveAttribute("aria-current", "page");

  // Unknown values show the default view.
  await page.goto("/dashboard/community/leaderboard?range=forever");
  await expect(ranges.first()).toHaveAttribute("aria-current", "page", { timeout: 30000 });
});

test("the suggestions board lists every suggestion with no filter rows, and voting is disabled", async ({ page }) => {
  await page.goto("/dashboard/community/ideas");
  await expect(page.getByRole("heading", { level: 1, name: "Suggestions" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("Voting opens with the community release. Nothing here is saved.").first()).toBeVisible();
  await expect(page.getByText("The shop takes no requests and has no voting.")).toBeVisible();
  await expect(page.getByText("The shop has no suggestion or voting system.")).toHaveCount(0);
  // The thread feature is gone from the sample board, and nothing takes its place.
  await expect(page.getByText("Build-along threads")).toHaveCount(0);

  // The default view: the most votes first, equal votes by the newer suggestion.
  const rows = page.locator(".cm-idea");
  await expect(rows).toHaveCount(5);
  await expect(rows.locator("h2")).toHaveText([
    "A parts checklist for Hardware journals",
    "Pin one project to your profile",
    "A random project button on Explore",
    "Show hours as metres of depth",
    "Peer scores on every project",
  ]);
  const upvotes = page.getByRole("button", { name: /^Upvote:/ });
  await expect(upvotes).toHaveCount(5);
  for (const button of await upvotes.all()) {
    await expect(button).toBeDisabled();
    await expect(button).toHaveCSS("border-top-style", "dashed");
    const lines = await button.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return new Set([...range.getClientRects()].map((rect) => rect.y)).size;
    });
    expect(lines).toBe(1);
  }

  // No filter or sort rows: every suggestion is on the one list, and an old filtered address shows the same list.
  await expect(page.getByRole("navigation", { name: "Filter by status" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Sort ideas" })).toHaveCount(0);
  await page.goto("/dashboard/community/ideas?status=planned&sort=newest");
  await expect(rows).toHaveCount(5, { timeout: 30000 });
  await expect(rows.first().locator("h2")).toHaveText("A parts checklist for Hardware journals");
});

test("a suggestion opens read only with its team reply, and back returns to Suggestions", async ({ page }) => {
  await page.goto("/dashboard/community/ideas/peer-scores");
  await expect(page.getByRole("heading", { level: 1, name: "Peer scores on every project" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("heading", { level: 2, name: "Team reply" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Upvote:/ })).toBeDisabled();
  await expect(page.getByText("Voting opens with the community release. Nothing here is saved.")).toBeVisible();
  await page.getByRole("link", { name: "Back to Suggestions" }).click();
  await expect(page).toHaveURL(/\/dashboard\/community\/ideas$/);
});

test("Community is in the main navigation, and its link is current on its pages", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/community/goals");
  const nav = page.getByRole("navigation", { name: "Participant" });
  await expect(nav).toBeVisible({ timeout: 30000 });
  await expect(nav.getByRole("link", { name: "Community" })).toHaveAttribute("aria-current", "page");
  const current = nav.locator('a[aria-current="page"]');
  await expect(current).toHaveCount(1);
});

test("the shared goals are plain bars with the figures written out", async ({ page }) => {
  test.skip(seeded.goalCount === 0, SEED_HINT);
  await page.goto("/dashboard/community#goals");
  const goals = page.locator("#goals");
  const bars = goals.getByRole("progressbar");
  await expect(bars).toHaveCount(seeded.goalCount, { timeout: 30000 });
  await expect(bars.first()).toHaveAttribute("aria-valuetext", "1,240 of 2,000, 62%");
  await expect(goals.getByText("1,240 of 2,000").first()).toBeVisible();
  await expect(goals.getByText("62%").first()).toBeVisible();
  // The Era goal counts Era Points, not approved hours, and the owner confirms the advance.
  await expect(goals.getByText(/Era Points from every finally approved project count toward the current Era/)).toBeVisible();
  await expect(page.getByText(/approved hours from every builder/i)).toHaveCount(0);
});

test("the slim Era banner is gone from every Community page, and the sample note appears only where sample data is on screen", async ({ page }) => {
  const expected: [string, number][] = [
    ["/dashboard/community", 1],
    ["/dashboard/community/news", 0],
    ["/dashboard/community/events", 1],
    ["/dashboard/community/leaderboard", 0],
    ["/dashboard/community/leaderboard?range=all", 0],
    ["/dashboard/community/ideas", 1],
    ["/dashboard/community/ideas/parts-checklist", 1],
    ["/dashboard/community/show-and-tell/session-2", 1],
  ];
  if (seeded.newsId) expected.push([`/dashboard/community/news/${seeded.newsId}`, 0]);
  if (seeded.eventId) expected.push([`/dashboard/community/events/${seeded.eventId}`, 0]);
  if (seeded.pastEventId) expected.push([`/dashboard/community/events/${seeded.pastEventId}`, 0]);
  for (const [path, count] of expected) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached({ timeout: 30000 });
    await expect(page.locator(".cm-banner"), path).toHaveCount(0);
    await expect(page.locator(".cm-staging"), path).toHaveCount(count);
  }
});

test("no Community page links to Slack or carries a comment form", async ({ page }) => {
  const missing = ROUTES.map(missingRow).find((reason) => reason !== null);
  test.skip(missing !== undefined, missing ?? "");
  // Every route is read before the verdict, so one report lists each page that breaks the rule.
  const offenders: string[] = [];
  for (const route of ROUTES) {
    await page.goto(route.path());
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached({ timeout: 30000 });
    const slack = await page.locator('#platform-main a[href*="slack"]').count();
    if (slack) offenders.push(`${route.name}: ${slack} link(s) to Slack`);
    const forms = await page.locator("textarea, input[name*='comment' i]").count();
    if (forms) offenders.push(`${route.name}: ${forms} comment field(s)`);
    const replies = await page.locator("form").filter({ has: page.getByRole("textbox") }).count();
    if (replies) offenders.push(`${route.name}: ${replies} form(s) with a text box`);
    const chat = await page.getByRole("button", { name: /comment|chat|message|reply/i }).count();
    if (chat) offenders.push(`${route.name}: ${chat} comment, chat or reply button(s)`);
  }
  expect(offenders).toEqual([]);
});

test("event cards use the full width: text on the left, date and RSVP on the right", async ({ page }) => {
  test.skip(!seeded.eventId, SEED_HINT);
  await setTheme(page, 1440, 900, "dark");
  await page.goto("/dashboard/community/events");
  await expect(page.getByRole("heading", { level: 1, name: "Events" })).toBeVisible({ timeout: 30000 });
  const card = page.locator(".cm-event").first();
  const box = await card.boundingBox();
  const main = await card.locator(".cm-event-main").boundingBox();
  const side = await card.locator(".cm-event-side").boundingBox();
  expect(box && main && side).toBeTruthy();
  // The right column sits beside the text (same row) and reaches the card's right edge.
  expect(side!.x).toBeGreaterThan(main!.x + main!.width - 1);
  expect(side!.x + side!.width).toBeGreaterThan(box!.x + box!.width - 40);
  // The date is on the right, not in the text column.
  await expect(card.locator(".cm-event-side .cm-event-day")).toBeVisible();
  await expect(card.locator(".cm-event-main .cm-event-day")).toHaveCount(0);
});

for (const width of [320, 375, 390]) {
  test(`community pages do not scroll sideways at ${width}px`, async ({ page }) => {
    const missing = ROUTES.map(missingRow).find((reason) => reason !== null);
    test.skip(missing !== undefined, missing ?? "");
    await setTheme(page, width, 844, "dark");
    for (const route of ROUTES) {
      await page.goto(route.path());
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached({ timeout: 30000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, route.name).toBeLessThanOrEqual(0);
    }
  });
}

for (const route of ROUTES.filter((route) => /^(Event|Past event|Show & Tell session|Next Show & Tell session|Suggestion|Suggestion with a team reply)$/.test(route.name))) {
  test(`${route.name} reads as one sheet with an unboxed fact list`, async ({ page }) => {
    const reason = missingRow(route);
    test.skip(reason !== null, reason ?? "");
    await page.goto(route.path());
    const sheet = page.locator("main article.cm-detail.pf-paper");
    await expect(sheet).toBeVisible({ timeout: 30000 });
    await expect(sheet.locator(".pf-paper")).toHaveCount(0);
    await expect(sheet.locator("dl.cm-facts")).toHaveCount(1);
    await expect(page.locator("main > .cm-facts")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Back to/ })).toBeVisible();
  });
}

test.describe("every Community page is WCAG 2.2 AA clean at both widths in both themes", () => {
  for (const route of ROUTES) {
    for (const [width, height] of VIEWPORTS) {
      for (const scheme of SCHEMES) {
        test(`${route.name} has no WCAG 2.2 AA violations at ${width}px, ${scheme}`, async ({ page }) => {
          const reason = missingRow(route);
          test.skip(reason !== null, reason ?? "");
          await setTheme(page, width, height, scheme);
          await page.goto(route.path());
          await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached({ timeout: 30000 });
          const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          expect(result.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
        });
      }
    }
  }
});

// ---- Deterministic edge cases ----
// These tests do not depend on the seeded rows or on the wall clock. The RSVP boundary is checked against the pure rules
// with an injected `now`, because the pages read the server clock and there is no test hook or query parameter that can
// move it. The page checks assert the invariant that each list renders either its rows or its honest empty/label copy, so
// they hold whether or not the seed and the nightly snapshot have run.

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

test.describe("Community lists explain both their full and their empty state", () => {
  test("shared goals show either bars with the figures written out or the empty-state copy", async ({ page }) => {
    await page.goto("/dashboard/community#goals");
    await expect(page.locator("#goals").getByRole("heading", { level: 2, name: "Shared goals" })).toBeVisible({ timeout: 30000 });
    const goals = page.locator("#goals");
    const bars = goals.getByRole("progressbar");
    const rows = page.locator("#goals ol.cm-goals > li");
    const empty = page.getByText(
      "No community goal is set yet. The team writes one here when the community has something to work toward together.",
      { exact: true },
    );

    if ((await bars.count()) === 0) {
      // Empty goals: one honest line replaces the whole list, with no bars and no stale figures.
      await expect(empty).toHaveCount(1);
      await expect(empty).toBeVisible();
      await expect(rows).toHaveCount(0);
      await expect(page.locator("#goals ol.cm-goals")).toHaveCount(0);
    } else {
      await expect(empty).toHaveCount(0);
      await expect(rows).toHaveCount(await bars.count());
      // Each goal prints its figures once, inside GoalBar.
      await expect(page.locator("#goals .cm-goal-value")).toHaveCount(await bars.count());
      for (const bar of await bars.all()) {
        await expect(bar).toHaveAttribute("aria-valuetext", /^[\d,]+ of [\d,]+, \d+%$/);
      }
    }
  });

  test("the leaderboard shows a captioned table of rows or the empty-state copy", async ({ page }) => {
    await page.goto("/dashboard/community/leaderboard");
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeAttached({ timeout: 30000 });
    const rows = page.locator(".cm-leader tbody tr");
    const empty = page.getByText(/No builder has approved hours here yet/);

    if ((await rows.count()) === 0) {
      await expect(empty).toBeVisible();
      await expect(page.locator(".cm-leader table")).toHaveCount(0);
      // The empty copy still points at the Settings page where stats visibility is controlled.
      await expect(page.locator('main .pf-empty a[href="/dashboard/settings"]')).toHaveCount(1);
    } else {
      await expect(empty).toHaveCount(0);
      await expect(page.locator(".cm-leader table")).toHaveCount(1);
      await expect(page.locator(".cm-leader caption")).toHaveText("This week, by approved hours");
      await expect(page.getByRole("columnheader", { name: "Approved hours" })).toBeVisible();
      await expect(rows.first().locator(".cm-rank")).toBeVisible();
    }
  });

  test("the snapshot line names its own day and never claims a live count", async ({ page }) => {
    await page.goto("/dashboard/community/leaderboard");
    await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeAttached({ timeout: 30000 });
    const note = page.locator("main p.cm-note");

    if ((await page.locator(".cm-leader tbody tr").count()) === 0) {
      // No rows means no snapshot line that could imply the board is current.
      await expect(note).toHaveCount(0);
      return;
    }

    await expect(note).toHaveCount(1);
    await expect(note).toContainText("Only builders who turned stats on in Settings appear.");
    await expect(note).not.toContainText(/live|real time|up to the second/i);
    const text = (await note.textContent())?.trim() ?? "";
    // A stale snapshot is labelled with its own UTC day; with no snapshot at all, the "first snapshot" wording is used.
    const dated = text.match(/^As of the snapshot for (\d{4}-\d{2}-\d{2})\. Only builders/);
    expect(dated || text.startsWith("As of the first snapshot."), `unexpected snapshot label: ${text}`).toBeTruthy();
    if (dated) {
      const parsed = new Date(`${dated[1]}T00:00:00.000Z`);
      expect(Number.isNaN(parsed.getTime())).toBe(false);
      expect(parsed.toISOString().slice(0, 10)).toBe(dated[1]);
    }
  });
});
