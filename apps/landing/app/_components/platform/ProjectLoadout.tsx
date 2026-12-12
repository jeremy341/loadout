import Image from "next/image";
import { Status } from "@/components/ui/Status";
import { statusKeyFor } from "@/components/ui/statuses";
import { projectTabHref } from "@/lib/platform/project-tabs";
import { TOOLBELT_MAX_PER_PROJECT } from "@/lib/platform/toolbelt";
import { ProjectTabLink } from "./ProjectTabs";
import { TRACK_SPRITES } from "./TrackIcon";
import "./project-loadout.css";

type Slot = { id: string; status: string; tool: { title: string } };
type Check = { code: string; label: string; state: "pass" | "fail" | "waiting" };

// The Loadout sheet of the owner's project page (.ulpi/design/project-page-loadout.md): what the build carries and what it still has
// to pack. Every value comes from the page; this only draws it. A slot is packed (solid), free or missing (dashed) or waiting
// (hatched); the slots repeat the words beside them, so they are hidden from screen readers. The compartments are plain groups under
// their h3, not regions: the Toolbelt tab already owns the "Toolbelt" region.
export function ProjectLoadout({
  base,
  track,
  level,
  levelCap,
  hoursToNextLevel,
  discount,
  slots,
  slotsClosed,
  open,
  checks,
  checksSummary,
}: Readonly<{
  base: string;
  track: string | null;
  level: number;
  levelCap: number;
  hoursToNextLevel: number | null;
  discount: string;
  slots: Slot[];
  slotsClosed: boolean;
  open: boolean;
  checks: Check[];
  checksSummary: string;
}>) {
  const sprite = track ? TRACK_SPRITES[track.toLowerCase()] : undefined;
  const free = Array.from({ length: Math.max(0, TOOLBELT_MAX_PER_PROJECT - slots.length) }, (_, index) => slots.length + index + 1);
  const missing = checks.filter((check) => check.state === "fail");
  return (
    <section className="pf-ld pf-paper" aria-labelledby="pf-ld-title">
      <h2 id="pf-ld-title" className="pf-z-heading">Loadout</h2>
      <div className="pf-ld-tray">
        <div className="pf-ld-box pf-ld-track">
          <h3 id="pf-op-level-title" className="pf-ld-heading">Track level</h3>
          {track ? (
            <>
              <div className="pf-ld-track-id">
                <span className="pf-ld-slot pf-ld-slot-lg" data-state="packed" aria-hidden="true">
                  {sprite ? <Image className="pf-z-icon" data-size="lg" src={`/loadout/sprites/${sprite}.png`} alt="" width={32} height={32} unoptimized /> : null}
                </span>
                <p className="pf-ld-track-name">
                  <span className="pf-ld-track-word">{track}</span>
                  <span className="pf-z-figure" data-size="md">LV.{level}</span>
                </p>
              </div>
              <span className="pf-wb-meter" aria-hidden="true">
                {Array.from({ length: levelCap }, (_, index) => (
                  <span key={index} data-on={index < level ? "true" : undefined} />
                ))}
              </span>
              <dl className="pf-wb-level">
                <div>
                  <dt>Hours to next level</dt>
                  <dd>{hoursToNextLevel === null ? "Top level reached" : `${hoursToNextLevel} H`}</dd>
                </div>
                <div>
                  <dt>Prize discount</dt>
                  <dd>{discount} off {track} prizes</dd>
                </div>
              </dl>
            </>
          ) : (
            <div className="pf-ld-track-id">
              <span className="pf-ld-slot pf-ld-slot-lg" data-state="missing" aria-hidden="true" />
              <p className="pf-op-note">Choose a track in Settings to see level progress. <ProjectTabLink tab="settings" href={projectTabHref(base, "settings")}>Open Settings</ProjectTabLink></p>
            </div>
          )}
        </div>

        <div className="pf-ld-box pf-ld-belt">
          <div className="pf-ld-head">
            <h3 id="pf-ld-belt-title" className="pf-ld-heading">Toolbelt</h3>
            <span className="pf-ld-count">{slots.length} of {TOOLBELT_MAX_PER_PROJECT} slots in use</span>
          </div>
          <ul className="pf-ld-belt-slots">
            {slots.map((slot) => {
              const key = statusKeyFor(slot.status);
              return (
                <li key={slot.id} className="pf-ld-belt-slot" data-state={slot.status === "confirmed" ? "packed" : "waiting"}>
                  <span className="pf-ld-belt-title">{slot.tool.title}</span>
                  {key ? <Status status={key} /> : <span>{slot.status}</span>}
                </li>
              );
            })}
            {free.map((number) => (
              <li key={`free-${number}`} className="pf-ld-belt-slot" data-state="missing">
                {/* Not "Slot n is free": the Toolbelt tab says that, and the page should not say it twice. */}
                {slotsClosed ? "Empty slot" : "Free slot"}
              </li>
            ))}
          </ul>
          <ProjectTabLink tab="toolbelt" href={projectTabHref(base, "toolbelt")}>Open Toolbelt</ProjectTabLink>
        </div>

        <div className="pf-ld-box pf-ld-kit">
          <h3 id="pf-op-reqs-title" className="pf-ld-heading">Ship kit</h3>
          {open ? (
            <>
              <span className="pf-ld-kit-slots" aria-hidden="true">
                {checks.map((check) => (
                  <span key={check.code} className="pf-ld-slot" data-state={check.state === "pass" ? "packed" : check.state === "fail" ? "missing" : "waiting"} />
                ))}
              </span>
              <p className="pf-op-requirements" data-testid="project-requirements-summary">{checksSummary}</p>
              {missing.length > 0 ? (
                <ul className="pf-ld-missing" aria-label="Still to pack">
                  {missing.map((check) => (
                    <li key={check.code}>{check.label}</li>
                  ))}
                </ul>
              ) : null}
              <ProjectTabLink tab="ship" href={projectTabHref(base, "ship")}>Review ship requirements</ProjectTabLink>
            </>
          ) : (
            <div className="pf-ld-track-id">
              <span className="pf-ld-slot pf-ld-slot-lg" data-state="packed" aria-hidden="true">
                <Image className="pf-z-icon" data-size="lg" src="/loadout/sprites/parcel.png" alt="" width={32} height={32} unoptimized />
              </span>
              <p className="pf-ld-shipped" data-testid="project-requirements-summary">Packed and shipped.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
