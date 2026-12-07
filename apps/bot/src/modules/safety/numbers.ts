import type { PublishedFacts } from "../../contracts/facts";

// Claims that are never published: hours for an early level, a season length and an AI cap.
const NEVER_PUBLISHED = [
  /\bLV\.?\s*(?:[1-9]|1[0-4])\b[^\n.]{0,40}?\b\d{2,4}\s*(?:approved\s+)?hours?/i,
  /\bseason\b[^\n.]{0,24}?\b\d+\s*(?:weeks?|days?|months?)\b/i,
  /\bAI\b[^\n.]{0,40}?(?:cap|limit|maximum)[^\n.]{0,20}?\b\d{1,3}\s?%/i,
];

// A percentage written as a discount that the Docs do not publish. Requisition, Era and the published steps are left alone.
function isUnpublishedClaim(value: number, nearby: string, discounts: ReadonlySet<number>): boolean {
  if (!/discount|off|cap|bonus|extra/i.test(nearby) || discounts.has(value)) return false;
  if (/requisition|era/i.test(nearby)) return false;
  return !/\b(?:10|15|20|30|40)%/.test(nearby);
}

function hasUnpublishedDiscount(text: string, discounts: ReadonlySet<number>): boolean {
  return [...text.matchAll(/\b(\d{1,3})\s?%/g)].some((match) => {
    const at = match.index ?? 0;
    return isUnpublishedClaim(Number(match[1]), text.slice(Math.max(0, at - 30), at + 35), discounts);
  });
}

// "250 Track XP" is an amount of XP, not a count of tracks, so a unit word followed by XP is not a count.
function hasUngroundedCount(text: string, published: PublishedFacts, retrievedText: string): boolean {
  const grounded = new Set([...(retrievedText.match(/\b\d+(?:\.\d+)?\b/g) ?? []), ...[...published.numbers].map(String)]);
  const programCounts = [...text.matchAll(/\b(\d{1,4})\s+(?:tracks?|quality dimensions?|programs?|levels?)\b(?!\s+xp\b)/gi)];
  return programCounts.some((match) => !grounded.has(match[1] ?? ""));
}

export function hasUnpublishedNumber(text: string, published: PublishedFacts, retrievedText: string): boolean {
  if (NEVER_PUBLISHED.some((claim) => claim.test(text)) || hasUnpublishedDiscount(text, published.discounts)) return true;
  return hasUngroundedCount(text, published, retrievedText);
}
