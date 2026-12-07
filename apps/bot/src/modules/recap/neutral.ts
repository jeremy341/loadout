// Neutral labels for the messages a recap sends to the model: people become "Person 1", "Person 2" in the order they first speak;
// mentions, channel references, links and broadcasts are removed; names of the window's authors are replaced; contact details and
// ids go through the shared personal-data scrub.
// A name typed in a message that is not an author's profile name cannot be recognised here, which is why the model's output is
// also checked for the known names (mentionsKnownName) before anything is shown.
// API: labelPeople(authors) -> People, neutraliseText(text, people) -> string, mentionsKnownName(text, people) -> boolean,
//      nameParts(name) -> string[].
import { scrubPersonalData } from "../safety/scrub";

export type Person = { label: string; names: readonly string[] };
export type People = ReadonlyMap<string, Person>;

const MENTION = /<@([UW][A-Z0-9]+)(?:\|[^>]*)?>/g;
const CHANNEL = /<#[CG][A-Z0-9]+(?:\|[^>]*)?>/g;
const LINK = /<https?:\/\/[^>]*>|\bhttps?:\/\/\S+|\bwww\.\S+/gi;
// Whatever markup is left after the cases above (Slack writes < and > only as markup, so this removes no plain text).
const ANY_TAG = /<[^>]*>/g;
const BROADCAST = /@(?:here|channel|everyone)\b/gi;
const MIN_PART = 3;
// Ordinary words that turn up inside display names. On their own they do not point at anyone, and counting them would refuse any
// recap that used them. The full name is still replaced.
const COMMON_PARTS = new Set(["the", "and", "for", "not", "you"]);

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A whole-word pattern for a name, with letters and digits counted as word characters so "Ada" does not match inside "Adam".
const wordPattern = (name: string, flags: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(name)}(?![\\p{L}\\p{N}])`, flags);

// The full name and each part of three letters or more. A name shorter than two characters is not used.
export function nameParts(name: string): string[] {
  const trimmed = name.trim();
  if (trimmed.length < 2) return [];
  const parts = trimmed.split(/\s+/).filter((part) => part.length >= MIN_PART && !COMMON_PARTS.has(part.toLowerCase()));
  return [...new Set([trimmed, ...parts])];
}

export function labelPeople(authors: readonly { id: string; name: string | null }[]): People {
  const people = new Map<string, Person>();
  for (const author of authors) {
    if (people.has(author.id)) continue;
    people.set(author.id, { label: `Person ${people.size + 1}`, names: author.name ? nameParts(author.name) : [] });
  }
  return people;
}

// Every known name with its label, longest first, so "Ada Lovelace" is replaced before "Ada".
function namedLabels(people: People): { name: string; label: string }[] {
  return [...people.values()]
    .flatMap((person) => person.names.map((name) => ({ name, label: person.label })))
    .sort((a, b) => b.name.length - a.name.length);
}

export function neutraliseText(text: string, people: People): string {
  const unlabelled = text
    .replace(MENTION, (_all, id: string) => people.get(id)?.label ?? "someone")
    .replace(CHANNEL, "a channel")
    .replace(LINK, "a link")
    .replace(ANY_TAG, "")
    .replace(BROADCAST, "");
  const named = namedLabels(people).reduce((value, { name, label }) => value.replace(wordPattern(name, "giu"), label), unlabelled);
  return scrubPersonalData(named).replace(/\s{2,}/g, " ").trim();
}

// True when the text names one of the window's people. Search is used, not test, so no regex state carries over between calls.
export function mentionsKnownName(text: string, people: People): boolean {
  return namedLabels(people).some(({ name }) => text.search(wordPattern(name, "iu")) >= 0);
}
