import { describe, expect, test } from "bun:test";
import {
  builderRedirect,
  handleLabel,
  isLegacyProfileTab,
  parseProfileTab,
  profileProjectHref,
  profileTabHref,
  PUBLIC_LEVELS_ENABLED,
  summariseHandles,
  topTrack,
} from "./profile-view";

const testEnv: Record<string, string | undefined> = process.env;

describe("isLegacyProfileTab", () => {
  test("the removed Journal tab is recognised so the page can redirect", () => {
    expect(isLegacyProfileTab("journal")).toBe(true);
    expect(isLegacyProfileTab(" Journal ")).toBe(true);
    expect(isLegacyProfileTab(["journal"])).toBe(true);
  });
  test("the current tabs and anything else are not legacy", () => {
    for (const raw of [undefined, "", "projects", "activity", "toolbelt", "zzz"]) expect(isLegacyProfileTab(raw)).toBe(false);
  });
});

describe("parseProfileTab", () => {
  test("the four views are recognised in any case and anything else is the overview", () => {
    expect(parseProfileTab("projects")).toBe("projects");
    expect(parseProfileTab(" Toolbelt ")).toBe("toolbelt");
    expect(parseProfileTab(["activity", "projects"])).toBe("activity");
    for (const raw of [undefined, "", "overview", "zzz", "journal"]) expect(parseProfileTab(raw)).toBe("overview");
  });
  test("the overview has no query in its address", () => {
    expect(profileTabHref("/dashboard/profile", "overview")).toBe("/dashboard/profile");
    expect(profileTabHref("/dashboard/profile", "projects")).toBe("/dashboard/profile?tab=projects");
  });
});

describe("profileProjectHref", () => {
  test("own projects open in the workspace, a visitor opens the public page of any project", () => {
    expect(profileProjectHref(true, "p1")).toBe("/dashboard/projects/p1");
    expect(profileProjectHref(false, "p1")).toBe("/dashboard/explore/p1");
  });
});

describe("handle display and summaries", () => {
  test("a builder without a handle is plain text", () => {
    expect(handleLabel("kestrel")).toBe("kestrel");
    expect(handleLabel(null)).toBe("a builder");
    expect(handleLabel("")).toBe("a builder");
  });
  test("the used-by row stops at 12", () => {
    const names = Array.from({ length: 15 }, (_, i) => `b${i}`);
    expect(summariseHandles(names)).toEqual({ shown: names.slice(0, 12), more: 3 });
    expect(summariseHandles(["a"])).toEqual({ shown: ["a"], more: 0 });
  });
  test("top track", () => {
    expect(topTrack([{ track: "Tools", level: 8 }, { track: "Systems", level: 3 }])).toEqual({ track: "Tools", level: 8 });
    expect(topTrack([{ track: "Hardware", level: 4 }, { track: "Systems", level: 4 }])).toEqual({ track: "Systems", level: 4 });
    expect(topTrack([{ track: "Tools", level: 0 }])).toBeNull();
  });
  test("public levels stay off until per-person hours exist", () => {
    expect(PUBLIC_LEVELS_ENABLED).toBe(false);
  });
});

describe("builderRedirect", () => {
  test("own handle goes to the own profile, mixed case to lower case", () => {
    expect(builderRedirect("a", "a", "kestrel", "kestrel")).toBe("own");
    expect(builderRedirect("a", "b", "Kestrel", "kestrel")).toBe("lower");
    expect(builderRedirect("a", "b", "kestrel", "kestrel")).toBeNull();
  });
});

describe("trackLevelCards", () => {
  test("profile badges use the person's approved hours and XP", async () => {
    const { trackLevelCards } = await import("./profile-view");
    const { trackProgress, LEVEL_CAP } = await import("./progress");
    const progress = trackProgress([{ track: "Tools", approvedMinutes: 600 }]);
    const cards = trackLevelCards((track) => progress.find((row) => row.track === track) ?? { approved: 0, xp: 0 });
    expect(cards.map((card) => card.track)).toEqual(["Tools", "Systems", "Compute", "Hardware"]);
    expect(cards[0]).toMatchObject({ approved: 10, xp: 100, level: 3, label: `LV.3 of ${LEVEL_CAP}` });
    expect(cards.slice(1).every((card) => card.approved === 0 && card.xp === 0 && card.level === 0)).toBe(true);
  });
  test("production profile badges show no fixture values when approved time is empty", async () => {
    const { trackLevelCards } = await import("./profile-view");
    const { trackProgress } = await import("./progress");
    const previous = testEnv.NODE_ENV;
    testEnv.NODE_ENV = "production";
    try {
      const empty = trackProgress([]);
      const cards = trackLevelCards((track) => empty.find((row) => row.track === track) ?? { approved: 0, xp: 0 });
      expect(cards.every((card) => card.level === 0 && card.approved === 0 && card.xp === 0)).toBe(true);
    } finally {
      if (previous === undefined) delete testEnv.NODE_ENV;
      else testEnv.NODE_ENV = previous;
    }
  });
});
