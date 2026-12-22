// /loadout-joke, pure rules: the joke service's address and reading its answer. Nothing here touches the network or Slack.
// API: JOKE_URL, parseJoke(json) -> string | null.

// The joke service, asked for its safe jokes only, with every flagged category left out.
export const JOKE_URL =
  "https://v2.jokeapi.dev/joke/Programming,Misc,Pun?safe-mode&blacklistFlags=nsfw,religious,political,racist,sexist,explicit&type=single,twopart";

const JOKE_MAX = 500;

type JokeAnswer = { error?: unknown; safe?: unknown; type?: unknown; joke?: unknown; setup?: unknown; delivery?: unknown; flags?: Record<string, unknown> };

// The service says the joke is safe and raises none of its flags.
function isClean(j: JokeAnswer): boolean {
  if (j.error !== false || j.safe !== true) return false;
  return !Object.values(j.flags ?? {}).some((flag) => flag === true);
}

// One line, or a setup and its punchline on two lines; null for any other shape.
function jokeText(j: JokeAnswer): string | null {
  if (j.type === "single") return typeof j.joke === "string" ? j.joke : null;
  const parts = [j.setup, j.delivery];
  if (j.type !== "twopart" || !parts.every((part) => typeof part === "string")) return null;
  return parts.join("\n");
}

// A joke from the service's answer. An error, a flagged or unsafe joke, an empty or long one, or another shape is null.
export function parseJoke(json: unknown): string | null {
  if (!json || typeof json !== "object") return null;
  const answer = json as JokeAnswer;
  const text = isClean(answer) ? jokeText(answer)?.trim() ?? "" : "";
  return text === "" || text.length > JOKE_MAX ? null : text;
}
