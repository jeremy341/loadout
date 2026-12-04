// Curated supplement for facts the docs do not carry (SPEC §5.7).
//
// Two decided mechanics have no docs page and no search-index entry: Toolbelt
// and Flagship. `toolbelt` and `flagship` return zero hits in the published
// index — verified. A docs-only RAG therefore cannot answer them at all, and a
// model asked anyway will invent something. A third entry, Season, exists because
// the Toolbelt text names "per season" while no page defines a season — an answer
// that quotes the only usage has to say the definition is missing.
//
// So these entries exist, and they are visibly different from a docs answer:
// every one carries its real source, a `provisional` flag, a `lastVerified`
// date, and an answer that MUST end with the label from `labelFor()`. Hannes
// never cites a docs URL for a supplement fact, because no such page exists —
// which is why `verifyUrl` is a *human's* re-check link and never joins the
// citation list a builder is told to trust.
//
// `lastVerified` is metadata, not output. It is not rendered: a date in a bot reply
// reads as a published schedule (§0.5), and `sanitizeAIOutput` blocks `YYYY-MM-DD`
// outright, so a reply carrying it would be dropped on the ticket path.
//
// The numbers below are the only place in the source where a program number is
// written down, and they are permitted here precisely because they cannot be
// retrieved. SPEC §9 criterion 73 scopes the no-literals test to src/config.ts.

import { PROGRAM } from "../config.js";

export interface SupplementEntry {
  id: string;
  patterns: RegExp[];
  /** Plain sentences; rendered as bullets. No invented links. */
  answer: string[];
  source: string;
  /** Where a human should look to re-check this. */
  verifyUrl: string;
  provisional: boolean;
  lastVerified: string;
}

// The site is config's, never a literal typed in here: a deployment that moves the docs must move
// the link a human is asked to re-check, or the re-check silently verifies a retired host.
const SITE = PROGRAM.site;

const p = (s: string) => new RegExp(s, "i");

export const SUPPLEMENT: SupplementEntry[] = [
  {
    id: "toolbelt",
    patterns: [
      p("\\btoolbelt\\b"),
      p("tool ?belt"),
      p("\\bequip\\b.*(tool|project|someone)"),
      p("use (someone else|other builders).*project"),
      p("does using a library pay"),
    ],
    answer: [
      "Use other builders' finished projects in your own, and both of you earn Ore.",
      "How it works: you build and ship an open-source project that gets accepted; another builder equips it inside their own project; the equipping project needs 25 approved hours and a reviewer confirms the tool does real work. Then both are rewarded.",
      "The builder who equips earns 50 Ore, once per tool.",
      "The maker of the tool earns 10 Ore for each verified user, capped at 500 Ore per tool per season.",
      "Equipping gives no Track XP.",
      "Up to two tools per project, and each equip needs a use note naming a file or feature.",
      "A maker can block a builder from equipping their tool.",
      "Equips and use notes are public — there are no direct messages in it.",
    ],
    source: "LOADOUT landing page, \"Toolbelt\" section; plans/proposals/toolbelt.md",
    verifyUrl: `${SITE}/#toolbelt`,
    provisional: true,
    lastVerified: "2026-12-04",
  },
  {
    id: "flagship",
    patterns: [p("\\bflagship"), p("general requisition"), p("extra ticket"), p("more than (six|6) tickets")],
    // Leads with the docs sentence, per C6. Never describes Flagships as an
    // announced route to earn a ticket.
    answer: [
      "The Docs say: \"Rare General Requisitions for exceptional community contributions are still being considered. They aren't an announced way to earn extra tickets.\"",
      "The landing page separately mentions Flagships, in the levels-and-rewards section, as the route a General Requisition would come through.",
      "So the settled part is what you can count on today: six Field Requisitions per track, at the published milestone levels, one usable per order. Anything beyond that is not an announced earning route.",
    ],
    source: '/docs/requisitions; landing page "Levels & rewards"',
    verifyUrl: `${SITE}/docs/requisitions`,
    provisional: true,
    lastVerified: "2026-12-04",
  },
  {
    id: "season",
    patterns: [p("\\bseason\\b"), p("how long.*era|era.*how long"), p("when (does|is) the (era|season)")],
    answer: [
      "\"500 Ore per tool per season\" is the only place a season is named, and no page defines one.",
      "What the Docs do say: each Era lasts two weeks, Eras are shared themes, and nothing advances on a timer — an Era ends when it meets both its points target and its minimum duration.",
      "Themes, targets and point values have not been published, and no sequence of named Eras or launch dates has been announced.",
    ],
    source: "/docs/eras#advance; /docs/progress#what-stays-with-you",
    verifyUrl: `${SITE}/docs/eras`,
    // The Era half is citable; the season definition is not. Marked provisional
    // because the sentence linking them is unresolved.
    provisional: true,
    lastVerified: "2026-12-04",
  },
];

export function matchSupplement(normQuestion: string): SupplementEntry | null {
  let best: { entry: SupplementEntry; len: number } | null = null;
  for (const entry of SUPPLEMENT) {
    for (const re of entry.patterns) {
      const m = re.exec(normQuestion);
      if (m && (!best || m[0].length > best.len)) best = { entry, len: m[0].length };
    }
  }
  return best?.entry ?? null;
}

/**
 * Mandatory label. Every supplement answer ends with this, or it is not sent.
 *
 * Two cases, and they are not the same claim. Toolbelt is genuinely absent from the docs, so the
 * answer says so and points at the landing page. Flagship and Season quote pages that do exist and
 * are provisional only about the part the site has not settled — and telling a builder "this is not
 * in the Docs" directly underneath a sentence they can find on a Docs page teaches them to distrust
 * the half that is correct.
 */
export function labelFor(entry: SupplementEntry): string {
  if (!entry.provisional) return "";
  const path = entry.verifyUrl.replace(/^https?:\/\/[^/]+/, "");
  const fromDocs = path.startsWith("/docs/");
  const where = fromDocs ? "the Docs page it came from" : "the landing page";
  const opening = fromDocs
    ? "Provisional: the published part is quoted above, and what the site has not settled is marked as unsettled."
    : "Not in the Docs yet — this is from the LOADOUT landing page and is provisional.";
  // `lastVerified` stays out of the reply on purpose. It is a maintenance stamp for whoever re-checks
  // the entry, and a date in a bot reply reads as a schedule the program has not published (§0.5).
  return `${opening} Check <${entry.verifyUrl}|${where}>.`;
}

export function renderSupplement(entry: SupplementEntry): string {
  const bullets = entry.answer.map((a) => `• ${a}`).join("\n");
  const label = labelFor(entry);
  return `${bullets}\n\n_${label || `Source: ${entry.source}`}_`;
}
