"use client";

import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { PageHeader } from "@/components/ui/PageHeader";

export default function CommunityError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <>
      <PageHeader title="Community" />
      <Callout tone="error" title="Community could not load" live>
        <p>Please try again.</p>
        <Button onClick={reset}>Try again</Button>
      </Callout>
    </>
  );
}
