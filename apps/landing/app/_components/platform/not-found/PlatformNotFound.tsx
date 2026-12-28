import { Button } from "@/components/ui/Button";
import { AskedPath } from "./AskedPath";
import "./not-found-map.css";

// The participant 404: an empty slot, centred in the page, with the number, one title, one line and the way back.
// `variant` says which frame it sits in: the sidebar shell or a focus page.
export function PlatformNotFound({ variant }: Readonly<{ variant: "shell" | "focus" }>) {
  return (
    <div className="pf-nf" data-variant={variant}>
      <div className="pf-nf-slot pf-slot">
        <p className="pf-nf-code">404</p>
        <h1 className="pf-z-title">Page not found</h1>
        <p className="pf-lead"><AskedPath /></p>
        <div className="pf-nf-actions">
          <Button href="/dashboard" variant="primary">Go home</Button>
          <Button href="/docs">Read the guides</Button>
        </div>
      </div>
    </div>
  );
}
