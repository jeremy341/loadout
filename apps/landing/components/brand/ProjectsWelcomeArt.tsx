import "./art.css";

// The one brand moment of the Projects list (the first empty Projects state; see .ulpi/design/projects.md): a small static lantern drawn in text. It has no
// motion and no meaning of its own, so it is hidden from assistive technology, and the "Hide ASCII drawings" preference removes it
// (art.css). It is mounted only by the empty Projects state.
const LANTERN = String.raw`    _
   ( )
  .-"-.
  |   |
  | * |
  '---'`;

export function ProjectsWelcomeArt() {
  return (
    <pre className="pf-art" aria-hidden="true">
      {LANTERN}
    </pre>
  );
}
