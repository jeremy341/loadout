// Two dashed ellipses behind a picture or an empty place, as on the homepage hero. Decoration only; styles/platform/details.css.
export function Orbit() {
  return (
    <svg className="pf-orbit" width="0" height="0" viewBox="0 0 320 180" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="90" rx="152" ry="44" transform="rotate(-9 160 90)" strokeDasharray="8 6" />
      <ellipse cx="160" cy="90" rx="112" ry="74" transform="rotate(16 160 90)" strokeDasharray="2 7" />
    </svg>
  );
}
