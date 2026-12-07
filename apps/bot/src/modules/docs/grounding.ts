// Grounding: every quantity in an answer must be in the retrieved text, next to the same unit when it names Ore, hours, XP,
// a percent, a level or a multiplier. Suffixed numbers (40h, 12k, 5x, 10th, 30%) and spelled numbers (forty) count as numbers.
// A source number with no unit of its own (a table cell) can stand for any unit: the check rejects a contradiction, not a gap.
export type GroundingInput = { retrievedText: string; factNumbers: ReadonlySet<number> };

type Unit = "ore" | "hours" | "xp" | "percent" | "level" | "times";
type Quantity = { value: number; unit: Unit | null };
type Token = { kind: "word"; word: string } | { kind: "num"; value: number; suffix: string; spelled: boolean };
type Source = { byUnit: Map<Unit, Set<number>>; values: Set<number>; unitless: Set<number> };
type Suffix = { factor: number; unit: Unit | null };

const TOKEN = /(?<![\p{L}\p{N}])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(%|\p{L}{1,3})?(?![\p{L}\p{N}])|\p{L}+/gu;
const SUFFIXES = new Map<string, Suffix>([
  ["", { factor: 1, unit: null }], ["%", { factor: 1, unit: "percent" }], ["k", { factor: 1000, unit: null }],
  ["h", { factor: 1, unit: "hours" }], ["hr", { factor: 1, unit: "hours" }], ["hrs", { factor: 1, unit: "hours" }],
  ["x", { factor: 1, unit: "times" }], ["xp", { factor: 1, unit: "xp" }],
  ["st", { factor: 1, unit: null }], ["nd", { factor: 1, unit: null }], ["rd", { factor: 1, unit: null }], ["th", { factor: 1, unit: null }],
]);
const UNIT_WORDS = new Map<string, Unit>([
  ["hour", "hours"], ["hours", "hours"], ["hr", "hours"], ["hrs", "hours"], ["ore", "ore"], ["xp", "xp"], ["percent", "percent"],
  ["level", "level"], ["levels", "level"], ["lv", "level"], ["lvl", "level"], ["times", "times"],
]);
const CONNECTORS = new Set(["and", "or", "to", "through", "thru"]);
const LOOK_AHEAD = 2;
const LOOK_BACK = 8;

const SMALL = new Map(Object.entries({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
}));
const TENS = new Map(Object.entries({ twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }));
type NumberWordKind = "unit" | "teen" | "tens" | "hundred" | "thousand";
type NumberWord = { kind: "unit" | "teen" | "tens"; value: number } | { kind: "hundred" | "thousand" };
const NUMBER_WORDS = new Map<string, NumberWord>([
  ...[...SMALL].map(([word, value]): [string, NumberWord] => [word, { kind: value >= 10 ? "teen" : "unit", value }]),
  ...[...TENS].map(([word, value]): [string, NumberWord] => [word, { kind: "tens", value }]),
  ["hundred", { kind: "hundred" }],
  ["thousand", { kind: "thousand" }],
]);
const FOLLOWS = new Map<NumberWordKind | "", readonly NumberWordKind[]>([
  ["", ["unit", "teen", "tens", "hundred", "thousand"]], ["unit", ["hundred", "thousand"]], ["teen", ["hundred", "thousand"]],
  ["tens", ["unit", "hundred", "thousand"]], ["hundred", ["unit", "teen", "tens", "thousand"]], ["thousand", ["unit", "teen", "tens", "hundred"]],
]);

export function isGrounded(answer: string, input: GroundingInput): boolean {
  const source = indexSource(quantitiesOf(input.retrievedText));
  return quantitiesOf(answer).every((quantity) => groundedQuantity(quantity, source, input.factNumbers));
}

function groundedQuantity(quantity: Quantity, source: Source, facts: ReadonlySet<number>): boolean {
  if (!quantity.unit) return source.values.has(quantity.value) || facts.has(quantity.value);
  return source.byUnit.get(quantity.unit)?.has(quantity.value) === true || source.unitless.has(quantity.value);
}

function indexSource(quantities: readonly Quantity[]): Source {
  const source: Source = { byUnit: new Map(), values: new Set(), unitless: new Set() };
  for (const quantity of quantities) {
    source.values.add(quantity.value);
    if (!quantity.unit) {
      source.unitless.add(quantity.value);
      continue;
    }
    const values = source.byUnit.get(quantity.unit) ?? new Set<number>();
    values.add(quantity.value);
    source.byUnit.set(quantity.unit, values);
  }
  return source;
}

// "one" is mostly a pronoun ("one of the tracks"): it counts only next to a unit.
function isBareOne(token: Extract<Token, { kind: "num" }>, unit: Unit | null): boolean {
  return token.spelled && token.value === 1 && !unit;
}

// The quantity the token at `index` states, or null when it is not a number that counts.
function quantityAt(tokens: readonly Token[], index: number): Quantity | null {
  const token = tokens[index];
  if (token?.kind !== "num") return null;
  const suffix = SUFFIXES.get(token.suffix);
  if (!suffix) return null;
  const unit = suffix.unit ?? unitAfter(tokens, index) ?? levelBefore(tokens, index);
  return isBareOne(token, unit) ? null : { value: token.value * suffix.factor, unit };
}

function quantitiesOf(text: string): Quantity[] {
  const tokens = mergeSpelled(scan(text));
  return tokens.flatMap((_, index) => quantityAt(tokens, index) ?? []);
}

function tokenOf(match: RegExpMatchArray): Token {
  const [all, whole, fraction = "", suffix = ""] = match;
  if (whole === undefined) return { kind: "word", word: all.toLocaleLowerCase() };
  return { kind: "num", value: Number(`${whole.replace(/,/g, "")}${fraction}`), suffix: suffix.toLocaleLowerCase(), spelled: false };
}

function scan(text: string): Token[] {
  return Array.from(text.matchAll(TOKEN), tokenOf);
}

// "forty two", "forty-two", "twelve hundred" and "two thousand" become one number token.
function mergeSpelled(tokens: readonly Token[]): Token[] {
  const out: Token[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const spelled = token?.kind === "word" ? spelledAt(tokens, index) : null;
    if (spelled) { out.push({ kind: "num", value: spelled.value, suffix: "", spelled: true }); index = spelled.end - 1; }
    else if (token) out.push(token);
  }
  return out;
}

type Spelling = { total: number; current: number };

function addSpelled(spelling: Spelling, word: NumberWord): void {
  if ("value" in word) spelling.current += word.value;
  else if (word.kind === "hundred") spelling.current = (spelling.current || 1) * 100;
  else {
    spelling.total += (spelling.current || 1) * 1000;
    spelling.current = 0;
  }
}

function spelledAt(tokens: readonly Token[], start: number): { value: number; end: number } | null {
  const spelling: Spelling = { total: 0, current: 0 };
  let last: NumberWordKind | "" = "";
  let end = start;
  for (; end < tokens.length; end++) {
    const token = tokens[end];
    const word = numberWord(token);
    if (!word || !FOLLOWS.get(last)?.includes(word.kind)) break;
    addSpelled(spelling, word);
    last = word.kind;
  }
  return end > start ? { value: spelling.total + spelling.current, end } : null;
}

function numberWord(token: Token | undefined): NumberWord | undefined {
  return token?.kind === "word" ? NUMBER_WORDS.get(token.word) : undefined;
}

// The unit the number is written next to: "178 approved hours", "12k Ore", "10th level".
function unitAfter(tokens: readonly Token[], index: number): Unit | null {
  for (let step = 1; step <= LOOK_AHEAD; step++) {
    const next = tokens[index + step];
    if (!next || next.kind === "num") return null;
    const unit = UNIT_WORDS.get(next.word);
    if (unit) return unit;
  }
  return null;
}

// Looking back from a number: a level word answers, numbers and connectors are passed over, any other word ends the search.
function levelStep(token: Token): "level" | "pass" | "stop" {
  if (token.kind !== "word" || CONNECTORS.has(token.word)) return "pass";
  return UNIT_WORDS.get(token.word) === "level" ? "level" : "stop";
}

// "level 15", "levels 5, 8 and 11": the number follows a level word, possibly through other numbers and connectors.
function levelBefore(tokens: readonly Token[], index: number): Unit | null {
  for (let step = 1; step <= LOOK_BACK; step++) {
    const previous = tokens[index - step];
    const found = previous ? levelStep(previous) : "stop";
    if (found !== "pass") return found === "level" ? "level" : null;
  }
  return null;
}
