// Text as a person typed it, from what Slack sends. Slash-command and message text arrives with &, < and > escaped and with
// mentions, channels and links written as Slack markup, so it is read back to plain words once, where it comes in. Anything
// posted from it still goes through userText (egress-text.ts), which escapes it again, so the plain words cannot ping or link.
// API: plainSlackText(raw) -> RawText.
import type { RawText } from "../text-names";

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">" };
// Slack markup has no < or > inside it, so one token runs from < to the next >.
const TOKEN = /<([^<>]*)>/g;

const decodeEntities = (text: RawText): RawText => text.replace(/&(?:amp|lt|gt);/g, (entity) => ENTITIES[entity] ?? entity);

function splitLabel(body: RawText): { target: RawText; label: RawText } {
  const bar = body.indexOf("|");
  return bar === -1 ? { target: body, label: "" } : { target: body.slice(0, bar), label: body.slice(bar + 1) };
}

// A link shows its label when the label is just the address (Slack's own auto-links), otherwise the label and the address,
// so nothing is hidden behind a label.
function linkText(target: RawText, label: RawText): RawText {
  if (label === "") return target.replace(/^mailto:/i, "");
  const bare = target.replace(/^(?:https?:\/\/|mailto:)/i, "").replace(/\/$/, "");
  return label === target || label === bare ? label : `${label} (${target})`;
}

function tokenText(body: RawText): RawText {
  const { target, label } = splitLabel(body);
  // <@U123|name> and <@U123>: the name when Slack gave one, otherwise the member id, as plain text.
  if (target.startsWith("@")) return label ? `@${label.replace(/^@/, "")}` : target;
  // <#C123|name> and <#C123>.
  if (target.startsWith("#")) return label ? `#${label}` : target;
  // <!here>, <!subteam^S123|@team>, <!date^...|fallback>: the label, or the word as a plain @word.
  if (target.startsWith("!")) return label || `@${target.slice(1).split("^")[0] ?? ""}`;
  return linkText(target, label);
}

export function plainSlackText(raw: RawText): RawText {
  return decodeEntities(raw.replace(TOKEN, (_all, body: RawText) => tokenText(body)));
}
