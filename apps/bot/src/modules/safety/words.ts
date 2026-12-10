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
