// Removes personal data from a question before it is stored or sent anywhere: the QA cache uses it.
// This is the explicit layer. The bot adds an allow-list on top of it (allowList.ts: only words from the Docs vocabulary survive),
// because a list of patterns can never name every way a person introduces themselves. The site has no Docs vocabulary, so on
// receipt it can only run this layer again and cap lengths; the allow-list runs bot-side.
// Every pattern is linear-time on any input: no nested or overlapping quantifiers, bounded repeats, a look-behind so a run of
// characters is scanned once, whitespace collapsed before the patterns run, and the trailing punctuation of a link trimmed in code
// (a lazy match with a look-ahead over the punctuation was quadratic).
// Only explicit forms are scrubbed ("I'm Jake", "my name is Jake", "Ask Jane Smith", "<name> from <place>", ages, handles,
// links, emails, phone numbers, Slack ids, school names). A capitalised word is never a name on its own, and a short list of
// programme and everyday words is never replaced, so "General Requisition" and "Era Points" survive.
//
// This file exists twice, byte for byte: apps/bot/src/modules/docs/scrub.ts and apps/landing/lib/platform/bot/scrub.ts (the site cannot import the bot).
// Keep both copies and both scrub.test.ts tables identical.
const COMMON = new Set(("a an the and or but so if of to in on at by for from with about as is are am was be been it its this that these those " +
  "i me my we our you your they their he she him her what when where why who which how can could do does did will would should may might must " +
  "not no yes new old here there just still also very really too all any some more most much many one two three four five six seven eight nine ten " +
  "first last next other only own same such than then them these which while after before because both each every few into over under up down out").split(" "));
const PROGRAMME = new Set(("loadout ore era eras point points requisition requisitions general field research mode technical depth originality execution " +
  "documentation systems system tools tool compute hardware track tracks level levels lv xp ship ships shipping hackatime hack club slack github digital " +
  "custom order orders prize prizes shop catalog discount discounts review reviewer helper helpers docs program draft stock pricing price progress " +
  "eligibility rsvp lifetime approved hours hour").split(" "));

const SLACK_MENTION = /<[@#][A-Za-z0-9]{1,24}(?:\|[^>\s<]{0,80})?>/g;
const SLACK_ID = /\b[UWBCGTD](?=[A-Z0-9]*\d)[A-Z0-9]{8,11}\b/g;
const EMAIL = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const URL_FULL = /\b(?:https?:\/\/|www\.)[^\s<>]+/giu;
const URL_BARE = /(?<![\p{L}\p{N}@.-])(?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|app|xyz|me|gg|ly|co|us|edu|ai|sh|page|site|tech|gov|uk|ca|de)\b(?:\/[^\s<>]*)?/giu;
const LINK_TAIL = new Set([...".,;:!?)"]);
const HANDLE = /(?<![\p{L}\p{N}_@])@[\p{L}\p{N}_.-]{2,32}/gu;
const DISCORD = /(?<![\p{L}\p{N}_.])[\p{L}\p{N}_.]{2,32}#\d{4}\b/gu;
const PHONE_INTL = /\+\d[\d ().-]{8,}\d/g;
const PHONE_US = /(?<!\d)(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g;
const AGE_OLD = /\b\d{1,2}[\s-]{0,3}(?:years?|yrs?)[\s-]{0,3}old\b/giu;
const AGE_YO = /\b\d{1,2}\s?y\.?o\.?(?![\p{L}\p{N}])/giu;
// "I'm 14, ..." and "im 14 how many ore", but not "I'm 15 hours in" or "I am 20 levels in".
const AGE_IM = /\b((?:i['’]?m|i am)\s)(?:1\d|2\d)(?![\d.:%]|\s?(?:hours?|hrs?|ore|eras?|points?|xp|levels?|days?|weeks?|minutes?|mins?|months?|projects?|ships?|commits?)\b)/giu;
const AGE_TURNED = /\b((?:turned|turning|turns|aged?)\s)(?:1\d|2\d)\b(?![.:%])/giu;
const SCHOOL_PROPER = /\b(?:\p{Lu}[\p{L}'.-]{0,24}\s){1,3}(?:High(?:\s+School)?|Middle\s+School|Junior\s+High|Academy|College|University|Prep|HS)\b/gu;
const SCHOOL_PLAIN = /\b((?:at|attend|attends|go to|goes to)\s+)(\p{L}+(?:\s+\p{L}+){0,2})\s+(?:high school|middle school|academy|college|university)\b/giu;
const FROM_INTRO = /\b((?:i['’]?m|i am|this is)\s+)(\p{L}+)\s+from\s+(\p{L}+)(?:\s+(\p{L}+))?/giu;
const NAME_WORD = "\\p{Lu}\\p{Ll}{1,19}";
const SELF_INTRO = new RegExp(`\\b((?:[Ii]['’]?[Mm]|[Ii] am|[Tt]his is)\\s+)(${NAME_WORD})(?:\\s+(${NAME_WORD}))?`, "gu");
const MY_NAME = /\b([Mm]y name(?:'s| is)\s+)([\p{L}'-]+)(?:\s+(\p{Lu}[\p{L}'-]*))?/gu;
const ADDRESSED = new RegExp(`\\b((?:[Aa]sk|[Tt]ell|[Ee]mail|[Dd][Mm]|[Cc]ontact|[Pp]ing|[Cc][Cc])\\s+)(${NAME_WORD})(?:\\s+(${NAME_WORD}))?`, "gu");
const NAME_FROM = /(\[name\]\s+from\s+)(\p{L}+)(?:\s+(\p{L}+))?/gu;
const PLACE_LEAD = /\b((?:i live in|i['’]?m from|i am from|im from|living in|live in|based in|located in)\s+)(\p{L}+)(?:\s+(\p{L}+))?/giu;

function isPlain(word: string): boolean {
  const lower = word.toLocaleLowerCase();
  return COMMON.has(lower) || PROGRAMME.has(lower);
}

// A lower-case word that reads like a verb, adverb or short filler, not like a name or a place.
function readsAsWord(word: string): boolean {
  return word.length < 3 || /(?:ing|ed|ly)$/i.test(word);
}

function isNameLike(word: string): boolean {
  if (isPlain(word)) return false;
  return /^\p{Lu}/u.test(word) || !readsAsWord(word);
}

// "New York" starts with an everyday word, so a capitalised "New" still counts as part of a place.
function isPlaceLike(word: string): boolean {
  if (word === "New") return true;
  return !isPlain(word) && !readsAsWord(word);
}

// The word after a place, kept when it is ordinary ("from texas how many hours"), consumed when it is part of the place ("new york").
function keepIfPlain(word: string | undefined): string {
  return word && !isPlaceLike(word) ? ` ${word}` : "";
}

type NameMatch = [match: string, lead: string, first: string, second?: string];
type PlaceMatch = [match: string, lead: string, place: string, rest?: string];
type IntroMatch = [match: string, lead: string, name: string, place: string, rest?: string];
type SchoolMatch = [match: string, lead: string, schoolWords: string];

function namedAfterLead(...[match, lead, first, second]: NameMatch): string {
  if (!isNameLike(first)) return match;
  return `${lead}[name]${second && !isNameLike(second) ? ` ${second}` : ""}`;
}

function fromIntro(...[match, lead, name, place, rest]: IntroMatch): string {
  if (!isNameLike(name) || !isPlaceLike(place)) return match;
  return `${lead}[name] from [place]${keepIfPlain(rest)}`;
}

function placeAfter(...[match, lead, place, rest]: PlaceMatch): string {
  if (!isPlaceLike(place)) return match;
  return `${lead}[place]${keepIfPlain(rest)}`;
}

function plainSchool(...[match, lead, schoolWords]: SchoolMatch): string {
  return schoolWords.split(/\s+/).every(isPlain) ? match : `${lead}[school]`;
}

// A link match runs to the next space, so the punctuation that ends a sentence is given back: "see x.com/a, thanks" keeps its comma.
function asLink(match: string): string {
  let end = match.length;
  while (end > 1 && LINK_TAIL.has(match.charAt(end - 1))) end -= 1;
  return `[link]${match.slice(end)}`;
}

const RULES: readonly ((text: string) => string)[] = [
  (text) => text.replace(SLACK_MENTION, " ").replace(SLACK_ID, " "),
  (text) => text.replace(EMAIL, "[email]"),
  (text) => text.replace(URL_FULL, asLink).replace(URL_BARE, asLink),
  (text) => text.replace(HANDLE, "[handle]").replace(DISCORD, "[handle]"),
  (text) => text.replace(PHONE_INTL, "[phone]").replace(PHONE_US, "[phone]"),
  (text) => text.replace(AGE_OLD, "[age]").replace(AGE_YO, "[age]").replace(AGE_IM, "$1[age]").replace(AGE_TURNED, "$1[age]"),
  (text) => text.replace(SCHOOL_PROPER, "[school]").replace(SCHOOL_PLAIN, plainSchool),
  (text) => text.replace(FROM_INTRO, fromIntro),
  (text) => text.replace(MY_NAME, namedAfterLead).replace(SELF_INTRO, namedAfterLead).replace(ADDRESSED, namedAfterLead),
  (text) => text.replace(NAME_FROM, placeAfter).replace(PLACE_LEAD, placeAfter),
];

export function scrubQuestion(raw: string): string {
  const start = raw.normalize("NFKC").replace(/[\u200b-\u200d\u2060\ufeff]/g, "").replace(/\s+/g, " ");
  return RULES.reduce((text, rule) => rule(text), start).replace(/\s+/g, " ").replace(/\s+([,.;!?])/g, "$1").trim();
}
