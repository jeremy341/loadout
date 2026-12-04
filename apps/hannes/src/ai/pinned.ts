// Pinned answers (SPEC §5.5.2).
//
// Retrieval is known to rank certain questions badly. "when does it open" puts
// /docs/eligibility#what-does-rsvp-do first, not #where-things-stand. A pinned
// entry fixes the CANDIDATE SET for a recognised question — it does not hardcode
// an answer. The text still comes out of the live sections and through the same
// model call, so a docs edit changes the reply. That is the whole point of
// building this bot on the corpus rather than on a rules file.

export interface PinnedEntry {
  id: string;
  /** tested against the normalised question */
  patterns: RegExp[];
  /** doc-relative section URLs, forced into the retrieval set, in order */
  citations: string[];
  /**
   * Ordering directive handed to the answer model. Phrased as coverage, not
   * content: it says which aspects must be addressed, never what value to
   * state.
   */
  mustCover?: string[];
}

const p = (s: string) => new RegExp(s, "i");

export const PINNED: PinnedEntry[] = [
  {
    id: "status",
    patterns: [
      p("\\b(is|are)\\b.*\\b(open|live|launched|started|running)\\b"),
      p("when\\b.*\\b(open|launch|start|begin)"),
      p("start date|release date|launch date"),
      p("when can i join"),
      p("\\bhas\\b.*\\bloadout\\b.*\\b(launched|opened|started)"),
      p("is it out yet|is it ready"),
    ],
    citations: [
      "/docs/eligibility#where-things-stand",
      "/docs/faq#has-loadout-launched",
      "/docs/eligibility#what-does-rsvp-do",
    ],
    mustCover: [
      "whether it has opened, and whether any date exists",
      "whether Hack Club has accepted it as a program, and whether funding is confirmed",
      "which parts do not exist yet (accounts, submissions, reviews, orders)",
      "what the docs list as decided versus still-to-finish",
      "what to do instead (RSVP, then register) and that an RSVP reserves nothing",
      "that the docs are marked draft and the numbers may change",
    ],
  },
  {
    id: "real-program",
    patterns: [
      p("real (hack club )?program"),
      p("\\bhas\\b.*\\bhack club\\b.*\\baccept"),
      p("is (this|loadout) (official|approved|accepted)"),
      p("hack club (accepted|approved|funding)"),
    ],
    citations: [
      "/docs/faq#is-this-a-real-hack-club-program",
      "/docs/eligibility#where-things-stand",
      "/docs/about",
    ],
  },
  {
    id: "ore-rate",
    patterns: [
      p("how much ore"),
      p("ore (per|a|an) hour"),
      p("how (much|many)\\b.*\\b(ore|do i (get|earn))"),
      p("what.*\\bhour\\b.*\\bworth|worth per hour"),
    ],
    citations: [
      "/docs/progress#work",
      "/docs/review#how-much-does-a-ship-earn",
      "/docs/faq#how-do-i-earn-ore",
    ],
  },
  {
    id: "levels",
    patterns: [
      p("how many hours\\b.*\\blv|how many hours\\b.*\\blevel"),
      p("\\blevel\\b.*\\bhow many hours"),
      p("what level (am i|do i (get|reach))"),
      p("hours (for|to) (level|lv)\\s?\\d+"),
    ],
    citations: ["/docs/progress#levels", "/docs/eligibility#where-things-stand"],
  },
  {
    id: "fit",
    patterns: [
      p("what (can|should) i (build|make)"),
      p("does my (idea|project) (fit|count|work)"),
      p("is my project (good|eligible|allowed)"),
      p("will (this|my project) (count|be accepted)"),
    ],
    citations: ["/docs/projects#fit", "/docs/projects#examples", "/docs/tracks#the-four-fields"],
  },
  {
    id: "time-tracking",
    patterns: [
      p("how (do|i) (track|log)\\b.*\\btime"),
      p("\\bhackatime\\b|\\blapse\\b"),
      p("time (setup|tracking|tracker)"),
      p("journal\\b.*\\b(hour|entries?)"),
    ],
    citations: ["/docs/time-setup", "/docs/tracking#tracked-journaled-and-approved-work"],
  },
  {
    id: "where-to-ask",
    patterns: [
      p("where (do|i) (ask|get help|go)"),
      p("who (do|i) (ask|contact)"),
      p("help channel|where.*\\bhelp\\b"),
      p("how (do|i) (contact|reach)\\b.*(someone|person|helper|team)"),
    ],
    citations: ["/docs/help", "/docs/faq#where-do-i-ask-something-else"],
  },
  {
    id: "fraud",
    patterns: [
      p("what happens if i (cheat|lie|fake)"),
      p("\\bcheat|plagiar|fraud"),
      p("can i get banned|do (i|they) get banned"),
      p("stolen project|someone else's work"),
    ],
    citations: ["/docs/review#fraud", "/docs/faq#what-happens-to-someone-who-cheats"],
  },
  {
    id: "ai-use",
    patterns: [
      p("can i use ai"),
      p("\\bai\\b.*(allowed|limit|percentage|help)"),
      p("chatgpt|copilot|claude|cursor"),
    ],
    citations: ["/docs/ai-teams#ai-help", "/docs/faq#can-i-use-ai"],
  },
  {
    id: "reset",
    patterns: [
      p("do (levels|xp|ore) (reset|expire|carry)"),
      p("\\b(era|season)\\b.*(reset|carry over|keep)"),
      p("what (stays|carries|persists)"),
    ],
    citations: ["/docs/progress#what-stays-with-you", "/docs/faq#does-an-era-reset-my-levels"],
  },
  {
    id: "requisitions",
    patterns: [
      p("what (is|are) (a )?requisition|requisitions? (do|for)"),
      p("how (do|i) (get|earn)\\b.*(ticket|requisition)"),
      p("discount.*(stack|combine|together)|stack.*discount"),
    ],
    citations: [
      "/docs/requisitions#how-you-earn-one",
      "/docs/requisitions#what-one-does",
      "/docs/faq#what-does-a-requisition-do",
    ],
  },
];

export function matchPinned(normQuestion: string): PinnedEntry | null {
  let best: { entry: PinnedEntry; len: number } | null = null;
  for (const entry of PINNED) {
    for (const re of entry.patterns) {
      const m = re.exec(normQuestion);
      if (m && (!best || m[0].length > best.len)) best = { entry, len: m[0].length };
    }
  }
  return best?.entry ?? null;
}
