// Where an order stands on its rail, for the Orders list and the order page. Pure, so it can be tested. It reads only what is
// stored: the status, the day each status was reached, the cancel event and the carrier that marks a grant.
import { formatOrderDay, ORDER_STATUSES, orderStatusLabel, statusDay, statusIndex, type OrderStatus } from "./orders";
import type { ViewOrder } from "./orders-view";
import { GRANT_CARRIER } from "./shop-rules";

export type RailStageState = "done" | "current" | "todo" | "skipped" | "cancelled";
export type RailStage = { key: OrderStatus | "cancelled"; label: string; state: RailStageState; day: string | null };
export type OrderRail = {
  mode: "moving" | "delivered" | "cancelled";
  // Moving and delivered orders list all four stages. A cancelled one lists the stages it reached, then Cancelled.
  stages: RailStage[];
  // The place on the four-place rail where the cart stands.
  at: number;
};

const stage = (order: ViewOrder, key: OrderStatus, state: RailStageState): RailStage => ({ key, label: orderStatusLabel(key), state, day: statusDay(order, key) });

export function orderRail(order: ViewOrder): OrderRail {
  // A cancelled row keeps status "placed" (shop-rules), so this is read first. Staff can also cancel a packed order.
  if (order.cancelled) {
    const reached: OrderStatus[] = order.dates.packed ? ["placed", "packed"] : ["placed"];
    return {
      mode: "cancelled",
      stages: [
        ...reached.map((key) => stage(order, key, "done")),
        { key: "cancelled", label: "Cancelled", state: "cancelled", day: formatOrderDay(order.cancelledOn) },
      ],
      at: reached.length - 1,
    };
  }

  const at = statusIndex(order.status);
  const delivered = order.status === "delivered";
  // A grant goes from placed to delivered, so the stages in between never happened.
  const grant = order.tracking?.carrier === GRANT_CARRIER;
  return {
    mode: delivered ? "delivered" : "moving",
    stages: ORDER_STATUSES.map((key, index) => {
      // Nothing is posted for a link or code, so it is never said to be shipped.
      if (order.noParcel && key === "shipped") return { ...stage(order, key, "skipped"), day: null };
      if (delivered) return stage(order, key, (grant || order.noParcel) && !order.dates[key] ? "skipped" : "done");
      return stage(order, key, index < at ? "done" : index === at ? "current" : "todo");
    }),
    at,
  };
}

// What stands in for the day when a stage has none.
export function railDayText(entry: RailStage): string {
  if (entry.day) return entry.day;
  if (entry.state === "todo") return "Not yet";
  return entry.state === "skipped" ? "Skipped" : "No date";
}
