// The word filter for names builders type, taken from Pixl (apps/server/src/moderation.ts, MIT; see docs/source-audit/DECISIONS.md).
// Normalized roots (see normalize below): lowercase, leetspeak folded, symbols
// stripped. Substring match, so common evasions like f.u-c_k or sh1t still hit.
// Keep words here only if they're rarely a substring of an innocent word/name
// - anything that collides with common English (see BLOCKED_WORD_BOUNDARY
// below) belongs there instead, not here.
const BLOCKED = [
  "fuck",
  "bitch",
  "asshole",
  "pussy",
  "whore",
  "slut",
  "siut",
  "faggot",
  "nigger",
  "nigga",
  "retard",
  "nazi",
  "hitler",
  "kys",
  "chink",
  "kike",
  "tranny",
  "wanker",
  "bastard",
  "douche",
  "penis",
  "vagina",
  "porn",
  "sexy",
  "jizz",
  "hentai",
  "blowjob",
  "handjob",
  "dildo",
  "milf",
  "boobs",
  "titties",
  "orgasm",
  "masturbat",
  "deepthroat",
];

// Insults matched as whole words only (substring would hit "father",
// "so fa table"…). Tokens are folded first, so fατ / f4t / faaat still count.
const BLOCKED_EXACT = [
  "fatty",
  "ugly",
  "dumbass",
  "idiot",
  "loser",
  "moron",
  "imbecile",
  "cum",
  "cums",
  "cumming",
  "cummed",
  "anal",
  "sex",
  "tits",
  "horny",
  "thot",
  "nudes",
  "nude",
  "fuk",
  "fuc",
  "fck",
  "fudk",
  "fux",
  "fack",
  "phuck",
  "dik",
  "dlck",
  "cok",
  "pnis",
  "ponis",
  "penus",
  "bich",
  "biatch",
  "shyt",
  "mf",
  "mfs",
  "mfer",
  "mfers",
];

// Words short/common enough to also spell out a piece of an innocent word or
// name once folded ("shit" in Prokshith, "spic" in Suspicious, "rape" in
// grape, "cunt" in Scunthorpe - the classic profanity-filter problem).
// Matched only when they form a whole letter-run on their own (see foldRuns),
// not as a substring of the whole flattened string like BLOCKED above. Trade-
// off: unlike BLOCKED, spacing these out ("s h 1 t") no longer defeats the
// separator between runs, so it won't be caught - acceptable given real
// reports were all innocent words tripping the old substring check, not
// anyone spacing these specific words out.
const BLOCKED_WORD_BOUNDARY = ["shit", "spic", "rape", "cock", "dick", "cunt"];

// Cyrillic/Greek lookalikes folded to the latin letters they imitate, so
// "fατ" or "сунт" can't slip past the filter.
const HOMOGLYPHS: Record<string, string> = {
  "а": "a", "в": "b", "с": "c", "е": "e", "н": "h", "к": "k", "м": "m",
  "о": "o", "р": "p", "т": "t", "у": "y", "х": "x", "г": "r", "и": "n",
  "п": "n", "ѕ": "s", "ј": "j", "і": "i", "ԁ": "d", "ԛ": "q", "ѡ": "w",
  "α": "a", "β": "b", "γ": "y", "δ": "d", "ε": "e", "η": "n", "ι": "i",
  "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "σ": "s", "ς": "s", "τ": "t",
  "υ": "u", "χ": "x", "ω": "w", "μ": "u", "λ": "l", "θ": "o", "π": "n",
  "ϲ": "c", "ϳ": "j", "ϝ": "f", "ѵ": "v", "ъ": "b", "ь": "b", "ц": "u",
  "ø": "o", "ß": "s", "æ": "a", "œ": "o", "ł": "l", "đ": "d", "ð": "d",
  "ħ": "h", "þ": "p", "ŧ": "t", "ı": "i", "ŋ": "n", "ə": "e", "ǝ": "e",
  "ɑ": "a", "ɔ": "o", "ƒ": "f", "ɡ": "g", "ĸ": "k", "ſ": "s", "ʃ": "s",
  "ʒ": "z", "ɐ": "a", "ʇ": "t", "ʞ": "k", "ɟ": "f", "ɹ": "r", "ʍ": "w",
};

const LEET: Record<string, string> = {
  "@": "a", "4": "a", "0": "o", "1": "i", "!": "i", "|": "i",
  "3": "e", "5": "s", "$": "s", "7": "t", "8": "b", "9": "g", "6": "g",
};

// One character -> the latin letter it reads as, or "" for separators.
function foldChar(ch: string): string {
  let c = ch.toLowerCase();
  if (HOMOGLYPHS[c]) c = HOMOGLYPHS[c];
  c = c.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  if (c.length > 1) c = c[0] ?? "";
  if (HOMOGLYPHS[c]) c = HOMOGLYPHS[c];
  if (LEET[c]) c = LEET[c];
  return c >= "a" && c <= "z" ? c : "";
}

export function normalize(raw: string): string {
  let out = "";
  for (const ch of raw) out += foldChar(ch);
  return out;
}

// Only collapses runs of 3+ identical letters ("fuuuck" -> "fuck"), not
// ordinary doubled letters ("frappecchino" has "pp"/"cc" pairs that are just
// normal English spelling, not stretching for evasion) - collapsing those
// too used to slide unrelated letters next to each other and spell out a
// blocked word that was never actually there ("frap|pe|cchino" -> "frapechino",
// which contains "rape").
function collapseRuns(flat: string): string {
  let out = "";
  let i = 0;
  while (i < flat.length) {
    let j = i;
    while (j < flat.length && flat[j] === flat[i]) j++;
    out += j - i >= 3 ? flat[i] : flat.slice(i, j);
    i = j;
  }
  return out;
}

function isExactBlocked(foldedToken: string): boolean {
  if (foldedToken === "") return false;
  const collapsed = collapseRuns(foldedToken);
  return BLOCKED_EXACT.includes(foldedToken) || BLOCKED_EXACT.includes(collapsed);
}

function isRunBlocked(foldedRun: string): boolean {
  if (foldedRun === "") return false;
  const collapsed = collapseRuns(foldedRun);
  return BLOCKED_WORD_BOUNDARY.includes(foldedRun) || BLOCKED_WORD_BOUNDARY.includes(collapsed);
}

// Splits raw into the maximal runs of foldable letters within it - anything
// foldChar treats as a separator (space, punctuation, a digit with no
// leetspeak reading, ...) breaks a run. "i.do_random.shit" -> ["i", "do",
// "random", "shit"], so a blocked word set off by a real separator still
// gets caught even though it's buried inside an unbroken word when embedded
// with no separator at all (see BLOCKED_WORD_BOUNDARY above).
function foldRuns(raw: string): string[] {
  const runs: string[] = [];
  let cur = "";
  for (const ch of raw) {
    const f = foldChar(ch);
    if (f === "") {
      if (cur) runs.push(cur);
      cur = "";
    } else cur += f;
  }
  if (cur) runs.push(cur);
  return runs;
}

export function containsBlocked(raw: string): boolean {
  const flat = normalize(raw);
  const collapsed = collapseRuns(flat);
  if (BLOCKED.some((bad) => flat.includes(bad) || collapsed.includes(bad))) return true;
  if (foldRuns(raw).some(isRunBlocked)) return true;
  return raw
    .split(/\s+/)
    .some((token) => isExactBlocked(normalize(token)));
}

// Stars out every span whose folded letters spell a blocked word, across
// spaces, dots, leetspeak, homoglyphs and stretched letters ("s h 1 t",
// "fuuuck", "fατ" all get censored). Everything else is left intact.
