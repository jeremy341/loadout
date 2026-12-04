// Synonym / alias expansion (SPEC §5.5.1).
//
// The published index does no stemming and drops no stopwords, so "requisition"
// and "requisitions" are different terms. Both happen to be indexed, but a
// query that only carries one form will miss a document that uses the other.
// This table bridges the vocabulary builders actually type to the vocabulary the
// docs use.
//
// Each entry names the page it was derived from, so a doc-wording change can be
// found by searching for its page here.

interface AliasGroup {
  /** terms in a user's question that trigger expansion */
  trigger: string[];
  /** additional terms to OR into the query */
  expand: string[];
  /** where the wording comes from */
  source: string;
  /**
   * When true the trigger terms are the ONLY signal and the group also routes to
   * the curated supplement, because the index has no hits for them at all.
   */
  supplement?: boolean;
}

export const ALIASES: AliasGroup[] = [
  { trigger: ["bolts", "bolt", "cores", "core", "points", "currency", "money"], expand: ["ore"], source: "/docs/progress" },
  { trigger: ["open", "launch", "start date", "when", "available", "live", "released"], expand: ["status", "eligibility", "opened"], source: "/docs/eligibility#where-things-stand" },
  { trigger: ["accepted", "approved by hack club", "real program"], expand: ["proposal", "hack club", "acceptance"], source: "/docs/faq#is-this-a-real-hack-club-program" },
  { trigger: ["level", "levels", "lv", "rank"], expand: ["level", "levels"], source: "/docs/progress#levels" },
  { trigger: ["xp", "experience"], expand: ["xp", "track"], source: "/docs/progress#xp" },
  { trigger: ["discount", "cheaper", "sale", "off"], expand: ["discount", "pricing"], source: "/docs/pricing" },
  { trigger: ["ticket", "tickets", "coupon", "voucher"], expand: ["requisition", "requisitions"], source: "/docs/requisitions" },
  { trigger: ["track", "field", "category"], expand: ["tracks", "tools", "systems", "compute", "hardware"], source: "/docs/tracks#the-four-fields" },
  { trigger: ["time", "hours", "timer", "tracking", "hackatime", "lapse"], expand: ["time", "tracking", "hackatime", "lapse"], source: "/docs/time-setup" },
  { trigger: ["ship", "submit", "submission", "deadline"], expand: ["ship", "shipping", "submitting"], source: "/docs/shipping" },
  { trigger: ["review", "reviewer", "judging", "criteria"], expand: ["review", "originality", "depth", "execution", "documentation"], source: "/docs/review" },
  { trigger: ["cheat", "ban", "fraud", "plagiarism"], expand: ["fraud", "cheating", "ban"], source: "/docs/review#fraud" },
  { trigger: ["ai", "chatgpt", "copilot", "llm"], expand: ["ai", "ai-teams"], source: "/docs/ai-teams" },
  { trigger: ["team", "teammate", "partner", "group"], expand: ["team", "teammate"], source: "/docs/ai-teams#can-i-build-with-a-teammate" },
  { trigger: ["era", "eras", "theme", "season"], expand: ["era", "eras"], source: "/docs/eras" },
  { trigger: ["prize", "prizes", "shop", "buy", "catalog", "catalogue", "item"], expand: ["prizes", "catalog", "pricing"], source: "/docs/prizes#catalog" },
  { trigger: ["research", "experiment", "benchmark", "paper"], expand: ["research"], source: "/docs/research" },
  { trigger: ["custom order", "not in the shop", "special request"], expand: ["custom-orders"], source: "/docs/custom-orders" },
  // Verified zero-hit terms. Kept so the question still routes somewhere useful.
  { trigger: ["toolbelt", "equip", "equip tool"], expand: [], source: "landing page", supplement: true },
  { trigger: ["flagship"], expand: [], source: "landing page", supplement: true },
];

/** Extra query terms for a normalised question. */
export function expandQuery(normQuestion: string): { terms: string[]; supplementHint: boolean } {
  const terms: string[] = [];
  let supplementHint = false;
  for (const group of ALIASES) {
    for (const trig of group.trigger) {
      if (!matchesTrigger(normQuestion, trig)) continue;
      if (group.supplement) supplementHint = true;
      for (const t of group.expand) if (!terms.includes(t)) terms.push(t);
      break;
    }
  }
  return { terms, supplementHint };
}

/**
 * Multi-word triggers need a substring test; single words must be whole words,
 * or "ai" matches "said", "main" and "explain" and floods the query.
 */
function matchesTrigger(text: string, trigger: string): boolean {
  if (trigger.includes(" ")) return text.includes(trigger);
  const escaped = trigger.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(text);
}
