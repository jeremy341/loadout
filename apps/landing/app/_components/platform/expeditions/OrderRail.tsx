import type { CSSProperties } from "react";
import { orderRail, railDayText, type RailStageState } from "@/lib/platform/order-rail";
import type { ViewOrder } from "@/lib/platform/orders-view";
import { PixelSprite } from "../PixelSprite";
import "./order-rail.css";

const MARK_PATHS: Partial<Record<RailStageState, string>> = {
  done: "M1 5h2v2h2V5h2V3h2V1h2v3H9v2H7v2H5v2H3V8H1z",
  skipped: "M2 5h8v2H2z",
  cancelled: "M2 2h2v2H2zM4 4h2v2H4zM6 6h2v2H6zM8 8h2v2H8zM8 2h2v2H8zM6 4h2v2H6zM4 6h2v2H4zM2 8h2v2H2z",
};

// Done, skipped and cancelled each have their own shape, so the state never rests on colour.
function Mark({ state }: Readonly<{ state: RailStageState }>) {
  const path = MARK_PATHS[state];
  return (
    <span className="ol-rail-mark" aria-hidden="true">
      {path ? (
        <svg viewBox="0 0 12 12" shapeRendering="crispEdges" focusable="false">
          <path d={path} />
        </svg>
      ) : null}
    </span>
  );
}

// An order's stages as a mine rail (brief .ulpi/design/order-ore-cart.md): the picture, which screen readers skip, and the
// stages in words, which carry all of it. The cart stands where the order is. `days` adds the day under each stage (the
// order page); the list shows the names only.
export function OrderRail({ order, label, days = false }: Readonly<{ order: ViewOrder; label: string; days?: boolean }>) {
  const rail = orderRail(order);
  return (
    <div className="ol-rail" data-mode={rail.mode} data-days={days || undefined} style={{ "--at": rail.at } as CSSProperties}>
      <div className="ol-rail-art" aria-hidden="true">
        <span className="ol-rail-track" data-part="ahead" />
        <span className="ol-rail-track" data-part="done" />
        {rail.mode === "cancelled" ? null : <span className="ol-rail-end" />}
        <span className="ol-rail-cart">
          <PixelSprite name={rail.mode === "moving" ? "ore-cart-loaded" : "ore-cart"} />
          {rail.mode === "delivered" ? <PixelSprite name="parcel" /> : null}
        </span>
        {rail.mode === "cancelled" ? (
          <span className="ol-rail-boards">
            <PixelSprite name="barrier" />
          </span>
        ) : null}
      </div>
      <ol className="ol-rail-stages" aria-label={label}>
        {rail.stages.map((entry) => (
          <li
            className="ol-rail-stage"
            data-state={entry.state}
            aria-current={entry.state === "current" || entry.state === "cancelled" ? "step" : undefined}
            key={entry.key}
          >
            <span className="ol-rail-name">
              <Mark state={entry.state} />
              <span>{entry.label}</span>
              {entry.state === "done" || entry.state === "current" || (entry.state === "skipped" && !days) ? (
                <span className="pf-sr">, {entry.state}</span>
              ) : null}
            </span>
            {days ? <span className="ol-rail-day">{railDayText(entry)}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
