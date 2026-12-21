// The guide the docs tab offers while a homepage section is on screen. guide-notes.test.ts checks that each guide and anchor exists.
export type GuideNote = { section: string; slug: string; anchor?: string; guide: string };

export const GUIDE_NOTES: readonly GuideNote[] = [
  { section: "tracks", slug: "projects", anchor: "tracks", guide: "What can I build?" },
  { section: "process", slug: "shipping", anchor: "checklist", guide: "Build & ship" },
  { section: "loop", slug: "progress", anchor: "what-stays-with-you", guide: "Ore, XP & levels" },
  { section: "shop", slug: "prizes", anchor: "pricing", guide: "Prizes & requests" },
  { section: "faq", slug: "review", anchor: "fraud", guide: "Project review" },
];

export const guideHref = (note: GuideNote) => `/docs/${note.slug}${note.anchor ? `#${note.anchor}` : ""}`;
