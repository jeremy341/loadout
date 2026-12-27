import { TRACK_BUILDS } from "@/app/_components/home/tracks-data";
import { TrackIcon } from "./TrackIcon";
import "./track-rows.css";

// The track picker of the Edit project dialog: four track rows, all native radios. The checked one is set by defaultValue, or
// held by the form when it passes value and onChange (React resets uncontrolled fields after every form action, even a refused one).
// The "Decide later" row is only for a project made before the wizard that still has no track (allowLater); a new project
// always has one.
export function TrackChoices({
  defaultValue = "",
  value,
  onChange,
  locked = false,
  allowLater = false,
}: Readonly<{ defaultValue?: string; value?: string; onChange?: (track: string) => void; locked?: boolean; allowLater?: boolean }>) {
  const current = value ?? defaultValue;
  const checkedProps = (track: string) =>
    value === undefined ? { defaultChecked: current === track } : { checked: current === track, onChange: () => onChange?.(track) };
  return (
    <>
      {locked ? <input type="hidden" name="track" value={current} /> : null}
      <div className="pf-track-rows">
        <div className="pf-choice-grid">
          {TRACK_BUILDS.map((build) => (
            <label className="pf-choice" data-track={build.name.toLowerCase()} key={build.name}>
              <input type="radio" name={locked ? undefined : "track"} value={build.name} {...checkedProps(build.name)} disabled={locked} />
              <span className="pf-track-art" aria-hidden="true"><TrackIcon track={build.name} /></span>
              <span className="pf-choice-name">{build.name}</span>
              <span className="pf-hint">{build.text}</span>
              <span className="pf-track-state" aria-hidden="true">{current === build.name ? "Selected" : null}</span>
            </label>
          ))}
          {allowLater ? (
            <label className="pf-choice pf-choice-later">
              <input type="radio" name={locked ? undefined : "track"} value="" {...checkedProps("")} disabled={locked} />
              <span className="pf-choice-name">Decide later</span>
              <span className="pf-hint">No track for now.</span>
            </label>
          ) : null}
        </div>
      </div>
    </>
  );
}
