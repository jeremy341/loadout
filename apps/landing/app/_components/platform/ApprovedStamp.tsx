import "./approved-stamp.css";

// The homepage footer's rubber stamp, on a project a reviewer approved. Decoration only: the status is already written in words
// beside it. It sits on an anchor with no height, so it follows the foot of whatever cover it comes after.
export function ApprovedStamp() {
  return (
    <span className="pf-stamp-anchor" aria-hidden="true">
      <span className="pf-stamp" lang="de">
        <span className="pf-stamp-word">Geprüft</span>
        <span className="pf-stamp-note">★ Revier ★</span>
      </span>
    </span>
  );
}
