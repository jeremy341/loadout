import { Button } from "@/components/ui/Button";
import { DepthNumeral } from "../../home/DepthNumeral";
import { AskedPath } from "./AskedPath";
import "./not-found-map.css";

// The participant 404, the same plain look as the public one (.ulpi/design/site-navigation-record.md): the depth, one title,
// one line and the way back. `variant` says which frame it sits in: the sidebar shell or a focus page.
export function PlatformNotFound({ variant }: Readonly<{ variant: "shell" | "focus" }>) {
  return (
    <div className="pf-nf" data-variant={variant}>
      <p className="pf-nf-depth" aria-hidden="true"><DepthNumeral depth={1404} /></p>
      <h1 className="pf-z-title">Sorry, you’ve hit rock bottom.</h1>
      <p className="pf-lead"><AskedPath /> The only way back is up.</p>
      <div className="pf-nf-actions">
        <Button href="/dashboard" variant="primary">Back to the surface ↑</Button>
        <Button href="/docs">Read the guides</Button>
      </div>
    </div>
  );
}
