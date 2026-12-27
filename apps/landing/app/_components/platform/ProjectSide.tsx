import Image from "next/image";
import Link from "next/link";
import { Status } from "@/components/ui/Status";
import { statusKeyFor } from "@/components/ui/statuses";
import { projectTabHref, type ProjectTabKey } from "@/lib/platform/project-tabs";
import { TOOLBELT_MAX_PER_PROJECT } from "@/lib/platform/toolbelt";
import { ProjectTabLink } from "./ProjectTabs";
import { ShipTabEntry } from "./ShipTabEntry";
import { TRACK_SPRITES } from "./TrackIcon";
import "./project-side.css";

type Slot = { id: string; status: string; tool: { title: string } };
type Check = { code: string; label: string; state: "pass" | "fail" | "waiting"; fix: { href: string; tab?: ProjectTabKey } };

// The ship checklist of the owner's project page (.ulpi/design/platform-layout-home-project-shop.md): one block per check, the
// checks still to clear with where to clear each, and the way to the ship page. It decides nothing; the server checks every rule.
export function ProjectShipCard({
  projectId,
  open,
  status,
  checks,
  checksSummary,
  checksLeft,
}: Readonly<{ projectId: string; open: boolean; status: string; checks: Check[]; checksSummary: string; checksLeft: number }>) {
  const missing = checks.filter((check) => check.state === "fail");
  const passed = checks.filter((check) => check.state === "pass").length;
  return (
    <section className="pf-ship-card pf-paper" id="ship" aria-labelledby="pf-ship-card-title">
      <div className="pf-side-head">
        <h2 id="pf-ship-card-title" className="pf-z-heading">Ship checklist</h2>
        {open ? <span className="pf-side-count">{passed} of {checks.length}</span> : null}
      </div>
      {open ? (
        <>
          <span className="pf-ship-slots" aria-hidden="true">
            {checks.map((check) => (
              <span key={check.code} data-state={check.state} />
            ))}
          </span>
          <p className="pf-op-requirements" data-testid="project-requirements-summary">{checksSummary}</p>
          {missing.length > 0 ? (
            <ul className="pf-ship-missing" aria-label="Still to pack">
              {missing.map((check) => (
                <li key={check.code}>
                  <span>{check.label}</span>
                  {check.fix.tab ? (
                    <ProjectTabLink tab={check.fix.tab} href={check.fix.href}>Fix<span className="pf-sr">: {check.label}</span></ProjectTabLink>
                  ) : (
                    <Link href={check.fix.href}>Fix<span className="pf-sr">: {check.label}</span></Link>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="pf-ship-shipped" data-testid="project-requirements-summary">Packed and shipped.</p>
      )}
      <ShipTabEntry projectId={projectId} status={status} checksLeft={checksLeft} primary={!open} />
    </section>
  );
}

// Track level and tool slots, at the head of the side sheet that also holds the links and the team.
export function ProjectTrackCard({
  base,
  track,
  level,
  levelCap,
  hoursToNextLevel,
  discount,
  slots,
  slotsClosed,
}: Readonly<{ base: string; track: string | null; level: number; levelCap: number; hoursToNextLevel: number | null; discount: string; slots: Slot[]; slotsClosed: boolean }>) {
  const sprite = track ? TRACK_SPRITES[track.toLowerCase()] : undefined;
  const free = Array.from({ length: Math.max(0, TOOLBELT_MAX_PER_PROJECT - slots.length) }, (_, index) => slots.length + index + 1);
  return (
    <>
      <section aria-labelledby="pf-op-level-title">
        <h2 id="pf-op-level-title" className="pf-z-heading">Track level</h2>
        {track ? (
          <>
            <div className="pf-side-track">
              {sprite ? <Image className="pf-z-icon" data-size="lg" src={`/loadout/sprites/${sprite}.png`} alt="" width={32} height={32} unoptimized /> : null}
              <span className="pf-side-track-name">{track}</span>
              <span className="pf-z-figure" data-size="md">LV.{level}</span>
            </div>
            <span className="pf-wb-meter" aria-hidden="true">
              {Array.from({ length: levelCap }, (_, index) => (
                <span key={index} data-on={index < level ? "true" : undefined} />
              ))}
            </span>
            <p className="pf-side-note">
              {hoursToNextLevel === null ? "Top level reached." : `${hoursToNextLevel} H to the next level.`} {discount} off {track} prizes.
            </p>
          </>
        ) : (
          <p className="pf-op-note">Choose a track in Settings to see level progress. <ProjectTabLink tab="settings" href={projectTabHref(base, "settings")}>Open Settings</ProjectTabLink></p>
        )}
      </section>

      <section aria-labelledby="pf-side-belt-title">
        <div className="pf-side-head">
          <h2 id="pf-side-belt-title" className="pf-z-heading">Tool slots</h2>
          <span className="pf-side-count">{slots.length} of {TOOLBELT_MAX_PER_PROJECT} in use</span>
        </div>
        <ul className="pf-side-slots">
          {slots.map((slot) => {
            const key = statusKeyFor(slot.status);
            return (
              <li key={slot.id} data-state={slot.status === "confirmed" ? "packed" : "waiting"}>
                <span>{slot.tool.title}</span>
                {key ? <Status status={key} /> : <span>{slot.status}</span>}
              </li>
            );
          })}
          {free.map((number) => (
            <li key={`free-${number}`} data-state="missing">{slotsClosed ? "Empty slot" : "Free slot"}</li>
          ))}
        </ul>
        <ProjectTabLink tab="toolbelt" href={projectTabHref(base, "toolbelt")}>Open Toolbelt</ProjectTabLink>
      </section>
    </>
  );
}
