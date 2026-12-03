"use client";

import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { PageHeader } from "@/components/ui/PageHeader";
import "@/app/_components/platform/ideas.css";

export default function IdeasError({ reset }: Readonly<{ error: Error & { digest?: string }; reset: () => void }>) {
  return (
    <div className="pf-id pf-id-error">
      <PageHeader title="Ideas" lead="Post what you want to build. Vote, or offer to help." />
      <Callout tone="error" live title="Ideas could not load">Try again. If the problem continues, come back in a little while.</Callout>
      <Button variant="primary" onClick={reset}>Try again</Button>
    </div>
  );
}
