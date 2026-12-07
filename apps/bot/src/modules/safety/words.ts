import { normalizeConfusables } from "./confusables";

const BANNED_WORDS = ["fuck", "shit", "kys", "killyourself", "retard", "cunt", "bitch", "nigger", "faggot"] as const;
const LEET: Readonly<Record<string, string>> = { "4": "a", "@": "a", "3": "e", "1": "i", "!": "i", "0": "o", "5": "s", "$": "s", "7": "t" };

function normalizedTokens(text: string): string[] {
  return normalizeConfusables(text).split(/\s+/).map((token) => {
    if (!/[a-z]/.test(token) || !/\d|[@!$]/.test(token)) return token;
    return Array.from(token, (char) => LEET[char] ?? char).join("");
  });
}

export function hasBannedWord(text: string): boolean {
  const tokens = normalizedTokens(text).join(" ");
  return BANNED_WORDS.some((word) => new RegExp(`(?:^|[^a-z])${word}(?:$|[^a-z])`, "i").test(tokens));
}

const MATCH_LEET: Readonly<Record<string, string>> = { "4": "a", "@": "a", "3": "e", "1": "i", "0": "o", "5": "s", "$": "s", "7": "t" };

function undoLeet(token: string): string {
  if (!/[a-z]/.test(token) || !/[\d@$]/.test(token)) return token;
  return Array.from(token, (char) => MATCH_LEET[char] ?? char).join("");
}

// The text the safeguarding screen matches on: confusable letters folded, zero-width and hidden characters stripped, apostrophes
// dropped, digits and symbols inside a word read as letters ("k1ll"), and every run of whitespace collapsed to one space.
// "!" is left alone so a sentence-ending "myself!" is not turned into "myselfi".
export function normaliseForMatch(text: string): string {
  return normalizeConfusables(text)
    .replace(/[\u202a-\u202e\u2066-\u2069\u180e\u115f\u1160\u3164]/g, "")
    .replace(/['\u2019`\u00b4]/g, "")
    .split(/\s+/)
    .filter((token) => token !== "")
    .map(undoLeet)
    .join(" ");
}
