import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { AskedPath } from "./AskedPath";
import { PLACES, ROADS, VIEW_BOX, routeTo } from "./map";
import "./not-found-map.css";

function Trail({ className, paths }: Readonly<{ className: string; paths: readonly string[] }>) {
  return (
    <svg className={className} viewBox={VIEW_BOX} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {paths.map((d) => <path key={d} d={d} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

// The participant 404 (brief .ulpi/design/not-found-paper-v2.md): the title, then a map of the real sections on one sheet.
// Pointing at a place, or tabbing to it, inks the trail there. Each trail follows its link in the markup, so the style sheet
// alone does that. `variant` says which frame it sits in: the sidebar shell or a focus page.
export function PlatformNotFound({ variant }: Readonly<{ variant: "shell" | "focus" }>) {
  return (
    <div className="pf-nf" data-variant={variant}>
      <PageHeader title="This page is not on the map" lead={<><AskedPath /> Pick a place and carry on.</>} />
      <Panel>
        <nav className="pf-nf-map" aria-label="Places to go">
          <p className="pf-nf-here">
            <svg className="pf-z-ornament" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M5 6 Q11 11 19 19" />
              <path d="M19 5 Q13 12 5 18" />
            </svg>
            You are here
          </p>
          <div className="pf-nf-ground">
            <Trail className="pf-nf-roads pf-z-ornament" paths={ROADS} />
            <ul className="pf-nf-places">
              {PLACES.map((place, index) => {
                const id = `pf-nf-${place.label.toLowerCase()}`;
                return (
                  <li key={place.href}>
                    <Button className="pf-nf-place" href={place.href} aria-labelledby={id} aria-describedby={`${id}-note`}>
                      <span id={id} className="pf-nf-name">{place.label}</span>
                      <span id={`${id}-note`} className="pf-nf-note">{place.note}</span>
                    </Button>
                    <Trail className="pf-nf-route" paths={routeTo(index)} />
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>
      </Panel>
    </div>
  );
}
