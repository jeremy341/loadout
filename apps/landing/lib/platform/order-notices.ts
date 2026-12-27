// The wording of notices to a buyer about their order. Pure: no database; tested in order-notices.test.ts. Sending, preferences
// and bans are handled by the callers through notices.ts and notifications-data.ts. A notice names the order, the Ore moved and
// the parcel's tracking. It never carries an address or a delivery link or code.
//
// API:
//   shopOrderNotice(orderId, order, event) -> { notice, key }   key makes one DM per order and state, or per new tracking, and one more
//                                                              of each after every undone shipment (order.undone) and for every
//                                                              replaced link or code (order.replacement)
//   customOrderNotice(step) -> { title, body }
import { BODY_MAX, clipText } from "./notifications";

export type OrderEvent = "ordered" | "shipped" | "delivered" | "cancelled" | "corrected";

// undone counts the shipments staff have undone on this order (orders-data.ts unfulfilOrder). replacement names one replaced link or
// code (the id of its audit row), so each replacement is told once.
export type OrderFacts = { number: string; totalOre: number; trackingNumber: string | null; carrier: string | null; undone?: number; replacement?: string };

type Wording = { title: string; body: string };

function parcelLine({ carrier, trackingNumber }: OrderFacts): string {
  if (!trackingNumber) return "";
  const number = `Tracking number: ${trackingNumber}`;
  return carrier ? `Carrier: ${carrier}\n${number}` : number;
}

const SHOP_ORDER: Record<OrderEvent, (order: OrderFacts) => Wording> = {
  ordered: ({ number }) => ({ title: `Order ${number}: we have bought it`, body: "Sending it to you is the next step." }),
  shipped: (order) => ({ title: `Order ${order.number} is on its way`, body: parcelLine(order) }),
  delivered: ({ number }) => ({ title: `Order ${number} is marked as delivered`, body: "Your orders page has the details." }),
  cancelled: ({ number, totalOre }) => ({ title: `Order ${number} has been cancelled`, body: `${totalOre} Ore went back to your balance.` }),
  corrected: (order) => ({
    title: `Order ${order.number}: delivery details updated`,
    body: parcelLine(order) || "Check your orders page for the current details.",
  }),
};

// The key format is stored in the outbox, so it stays the same when the wording changes.
function dedupeKey(orderId: string, order: OrderFacts, event: OrderEvent): string {
  if (event !== "corrected") return `order:${orderId}:${event}`;
  const parcel = [order.carrier, order.trackingNumber].filter(Boolean).join(" ");
  return `order:${orderId}:corrected:${order.trackingNumber ? `Tracking: ${parcel}` : ""}`;
}

export function shopOrderNotice(orderId: string, order: OrderFacts, event: OrderEvent): { notice: Wording & { href: string }; key: string } {
  // The order goes through its states again after an undo, so each round needs its own key. The first round keeps the plain one.
  const round = order.undone ? `:undone-${order.undone}` : "";
  const replaced = order.replacement ? `:replaced-${order.replacement}` : "";
  return { notice: { ...SHOP_ORDER[event](order), href: "/dashboard/orders" }, key: `${dedupeKey(orderId, order, event)}${replaced}${round}` };
}

export type CustomOrderStep =
  | { step: "received" | "resubmitted" | "changes-requested" | "quote-ready" | "quote-declined" | "bought" | "shipped" | "delivered" }
  | { step: "declined" | "cancelled"; reason: string }
  | { step: "accepted"; totalOre: number };

export function customOrderNotice(move: CustomOrderStep): Wording {
  switch (move.step) {
    case "received":
      return { title: "Custom Order: we have your request", body: "Staff will review it next." };
    case "resubmitted":
      return { title: "Custom Order: your changes are in", body: "Staff will look at the updated request." };
    case "changes-requested":
      return { title: "Custom Order: changes needed", body: "Open your request to read the note from staff." };
    case "cancelled":
      return { title: "Custom Order: cancelled and refunded", body: clipText(`Your Ore went back to your balance. Reason: ${move.reason}`, BODY_MAX) };
    case "declined":
      // The reason is written by staff and can be longer than a notification body.
      return { title: "Custom Order: request turned down", body: clipText(`Reason: ${move.reason}`, BODY_MAX) };
    case "quote-ready":
      return { title: "Custom Order: your quote is ready", body: "Check the price and delivery terms, then accept or decline it." };
    case "quote-declined":
      return { title: "Custom Order: you declined the quote", body: "The request is closed and no Ore was charged." };
    case "accepted":
      return { title: "Custom Order: quote accepted", body: `${move.totalOre.toLocaleString("en-US")} Ore was taken from your confirmed balance.` };
    case "bought":
      return { title: "Custom Order: item bought", body: "It has been ordered from a supplier." };
    case "shipped":
      return { title: "Custom Order: on its way", body: "Your request page shows the tracking number." };
    case "delivered":
      return { title: "Custom Order: marked as delivered", body: "That completes this request." };
  }
}
