import type { CSSProperties } from "react";
import { PixelSprite } from "./PixelSprite";
import "./wizard-rail.css";

// The new-project steps as a mine rail (brief .ulpi/design/focus-and-sign-in.md): one track under the step names, gold as far as the
// builder has come and dark steel ahead, the buffer at the end of the line and the ore cart standing over the current step. The
// picture is decoration; the list of step buttons under it says everything in words.
export function WizardRailArt({ count, at }: Readonly<{ count: number; at: number }>) {
  return (
    <div className="pf-wiz-rail-art" aria-hidden="true" style={{ "--n": count, "--at": at } as CSSProperties}>
      <span className="pf-wiz-rail-track" data-part="ahead" />
      <span className="pf-wiz-rail-track" data-part="done" />
      <span className="pf-wiz-rail-end" />
      <span className="pf-wiz-rail-cart">
        <PixelSprite name="ore-cart" />
      </span>
    </div>
  );
}

// The same 12-unit tick the order rail uses beside a stage that happened.
export const RAIL_TICK = "M1 5h2v2h2V5h2V3h2V1h2v3H9v2H7v2H5v2H3V8H1z";
