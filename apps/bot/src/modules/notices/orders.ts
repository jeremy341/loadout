// Fulfiller order-alert opt-in, switched by DM: "orders on", "orders off", "orders status" (W3.6, spec section 5).
// The setting is kept on the site (its fulfiller-alerts route), so it survives a restart. Only a person with the fulfiller role can change
// or read it there. The reply reports only what the site confirmed: when the site cannot be reached or its answer is unclear, the reply
// says so and claims no change.
// API: parseOrdersCommand(text) -> "on" | "off" | "status" | null; ordersReply(site, slackId, command) -> Promise<string>.
import { SiteError, type SiteClient } from "../../types";

export type OrdersCommand = "on" | "off" | "status";

export function parseOrdersCommand(text: string): OrdersCommand | null {
  const m = /^orders\s+(on|off|status)$/i.exec(text.trim());
  const word = m?.[1];
  if (!word) return null;
  return word.toLowerCase() as OrdersCommand;
}

const NOT_FULFILLER = "Order alerts are for fulfillers.";
const CANNOT_READ = "I could not reach the site to check order alerts, so nothing changed. Try again later.";
const UNCONFIRMED = "I could not confirm that change with the site. Send orders status to see the current setting.";
const STATUS_ON = "Order alerts are on.";
const STATUS_OFF = "Order alerts are off.";
const CHANGED_ON = "Order alerts are on. Send orders off to stop.";
const CHANGED_OFF = "Order alerts are off.";

type FulfillerSite = Pick<SiteClient, "fulfillerAlert" | "setFulfillerAlert">;

// Status is a read. A person without the fulfiller role is told that the alerts are for fulfillers.
async function statusReply(site: FulfillerSite, slackId: string): Promise<string> {
  const state = await site.fulfillerAlert(slackId).catch(() => null);
  if (!state) return CANNOT_READ;
  if (!state.fulfiller) return NOT_FULFILLER;
  return state.on ? STATUS_ON : STATUS_OFF;
}

// A change is reported only once the site has confirmed it. A refusal for a person without the role is said as such; any other
// failure (unreachable, timed out, a contract break) leaves the outcome unknown, so it is said as unconfirmed.
async function changeReply(site: FulfillerSite, slackId: string, on: boolean): Promise<string> {
  try {
    const confirmed = await site.setFulfillerAlert(slackId, on);
    return confirmed.on ? CHANGED_ON : CHANGED_OFF;
  } catch (err) {
    return err instanceof SiteError && err.code === "not_fulfiller" ? NOT_FULFILLER : UNCONFIRMED;
  }
}

// Applies an "orders" command and returns the text to send.
export function ordersReply(site: FulfillerSite, slackId: string, command: OrdersCommand): Promise<string> {
  if (command === "status") return statusReply(site, slackId);
  return changeReply(site, slackId, command === "on");
}
