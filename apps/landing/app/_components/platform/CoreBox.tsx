import Link from "next/link";
import { coreLabel, layerDepth, layerName, type Core } from "@/lib/platform/core-box";
import { formatDepth } from "@/lib/platform/progress";
import "./core-box.css";

// The builder's depth at the foot of the sidebar: the figure, the core (solid is approved, by track; hatched is waiting) and the
// named hours. One link to the profile. The rows below the figure leave as the room under the nav shrinks (core-box.css), so the
// link's name says all of it.
export function CoreBox({ core }: Readonly<{ core: Core }>) {
  const { metres, layers, waitingHours } = core;
  const empty = layers.length === 0 && waitingHours === 0;
  const rows = layers.length + (waitingHours > 0 || empty ? 1 : 0);
  return (
    <Link className="pf-corebox pf-paper" href="/dashboard/profile" aria-label={coreLabel(core)}>
      <span className="pf-corebox-body" aria-hidden="true" data-rows={rows}>
        <span className="pf-corebox-head">
          <span className="pf-corebox-label">Depth</span>
          <span className="pf-corebox-figure">{formatDepth(metres)}</span>
        </span>
        <span className="pf-corebox-core" data-empty={empty}>
          {layers.map((layer) => (
            <span key={layerName(layer)} className="pf-corebox-layer" data-track={layer.track?.toLowerCase()} style={{ flexGrow: layer.minutes }} />
          ))}
          {waitingHours > 0 ? <span className="pf-corebox-layer pf-corebox-hatch" style={{ flexGrow: waitingHours * 60 }} /> : null}
        </span>
        <span className="pf-corebox-rows">
          {layers.map((layer) => (
            <span key={layerName(layer)} className="pf-corebox-row pf-corebox-track">
              <span className="pf-corebox-key" data-track={layer.track?.toLowerCase()} />
              <span>{layerName(layer)}</span>
              <span className="pf-corebox-value">{layerDepth(layer)}</span>
            </span>
          ))}
          {waitingHours > 0 ? (
            <span className="pf-corebox-row">
              <span className="pf-corebox-key pf-corebox-hatch" />
              <span>In review</span>
              <span className="pf-corebox-value">{waitingHours} h</span>
            </span>
          ) : null}
          {empty ? <span className="pf-corebox-none">No approved hours</span> : null}
        </span>
      </span>
    </Link>
  );
}
