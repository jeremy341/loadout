import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { AskedPath } from "./AskedPath";
import "./not-found-map.css";

// The participant 404, built like every other page of the platform: the page header, then the shared empty state.
// `variant` says which frame it sits in: the sidebar shell or a focus page.
export function PlatformNotFound({ variant }: Readonly<{ variant: "shell" | "focus" }>) {
  return (
    <div className="pf-nf" data-variant={variant}>
      <PageHeader title="Page not found" lead={<AskedPath />} />
      <EmptyState
        action={
          <span className="pf-nf-actions">
            <Button href="/dashboard" variant="primary">Go home</Button>
            <Button href="/docs">Read the guides</Button>
          </span>
        }
      >
        The link may be old or mistyped, or the page may have been removed.
      </EmptyState>
    </div>
  );
}
