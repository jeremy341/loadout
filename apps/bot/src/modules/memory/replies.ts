// Private replies for historical facts and deletion. Fact text is escaped on display.
import { escapeText, joinSafe, mention, mrkdwn, userText, type SafeText } from "../../slack/egress";
import { MEMORY_ID_MAX, MEMORY_REASON_MAX, MEMORY_TEXT_MAX } from "./command";


export const OFF_SAVED = escapeText("Memory is off for you. I deleted the stored facts about you and will not learn new ones. Send memory on to undo it.");
export const OFF_UNSAVED = escapeText("I could not save the change, so nothing was deleted yet. Send memory off again to retry.");
export const ON_SAVED = escapeText("Memory is on for you. I may remember harmless things you tell me, like what you are building. Send memory off to stop and delete them.");
export const ON_UNSAVED = escapeText("I could not save the change, so memory is still off. Send memory on again to retry.");
export const VIEW_OFF = escapeText("Memory viewing is switched off.");
export const SHOW_FAILED = escapeText("I could not read your memory just now. Nothing was changed. Try again in a moment.");
export const UNCHECKED = escapeText("I could not check the stored facts against the name list just now, so I am not showing them. Try again in a moment.");
export const DELETED_ONE = escapeText("Deleted that fact.");
export const NO_SUCH_FACT = escapeText("No fact has that id. You can use memory delete all to remove all your stored facts.");
export const DELETE_FAILED = escapeText("I could not delete that just now. Nothing was deleted yet. Try again in a moment.");
export const USAGE_DELETE = escapeText("Use memory delete <id> or memory delete all.");
export const ADMIN_ONLY_LOOKUP = escapeText("Only admins can look up someone's memory.");
export const ADMIN_ONLY_PURGE = escapeText("Only admins can purge someone's memory.");
export const USAGE_LOOKUP = escapeText("Use memory lookup <@person> <reason>. The reason is required and is kept in the audit record.");
export const USAGE_PURGE = escapeText("Use memory purge <@person> <reason>. The reason is required and is kept in the audit record.");
export const REASON_REQUIRED = escapeText("Give a reason after the person. It is kept in the audit record.");
export const REASON_LONG = escapeText(`Keep the reason to ${MEMORY_REASON_MAX} characters or fewer.`);
export const LOOKUP_FAILED = escapeText("I could not look that up, so nothing was shown. Try again in a moment.");
export const PURGE_FAILED = escapeText("I could not remove that memory, so nothing was deleted yet. Try again in a moment.");
export const NOTICE_FAILED = escapeText("I could not tell that person, so let them know another way if you need to.");
// The notice names neither the admin nor the reason.
export const LOOKED_AT_NOTICE = escapeText("An admin looked at the memory the bot keeps about you.");

export type FactLine = { id: string; text: string };

// One line per fact, with its id, so the person can delete it. Text is cut and escaped; the id is shown as a plain word.
function factLines(facts: readonly FactLine[]): SafeText {
  return joinSafe(facts.map((fact) => mrkdwn`• ${userText(fact.id, { oneLine: true, max: MEMORY_ID_MAX })}: ${userText(fact.text, { oneLine: true, max: MEMORY_TEXT_MAX })}`));
}

function hiddenNote(hidden: number): SafeText {
  if (hidden === 0) return escapeText("");
  const one = hidden === 1;
  return escapeText(`${hidden} stored ${one ? "fact did" : "facts did"} not pass the identity check, so ${one ? "it is" : "they are"} not shown. memory delete all removes ${one ? "it" : "them"}.`);
}

// The person's own listing, or an admin's listing of someone else's (where "who" is that person's mention).
export function listingText(shown: readonly FactLine[], hidden: number, who: SafeText | null = null): SafeText {
  const head = who
    ? mrkdwn`Stored memory for ${who}.`
    : escapeText("Your stored memory.");
  const body = shown.length === 0 ? escapeText("No facts are kept.") : factLines(shown);
  return joinSafe([head, body, hiddenNote(hidden)].filter((part) => part !== ""), "\n");
}

export function deletedAllText(removed: number): SafeText {
  if (removed === 0) return escapeText("You have no stored facts.");
  return escapeText(`Deleted ${removed} stored ${removed === 1 ? "fact" : "facts"}.`);
}

export function purgeText(target: string, removed: number): SafeText {
  return mrkdwn`Removed ${removed} stored ${escapeText(removed === 1 ? "fact" : "facts")} for ${mention(target)}. Their consent is unchanged.`;
}

export function lookupText(target: string, shown: readonly FactLine[], hidden: number): SafeText {
  return listingText(shown, hidden, mention(target));
}
