"use client";

import { useEffect } from "react";
import { Button } from "@/reviewer-dash/app/_ui/ui";

// A desk page that failed to render stays inside the desk, with the sidebar, instead of the public cave-in page.
// `retry` asks the server for the page again; `reset` alone would redraw the same failed result.
export default function DeskError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex min-h-[calc(100dvh-160px)] flex-col items-center justify-center gap-4 text-center">
      <h1 className="hc-title">This page didn&apos;t load</h1>
      {error.digest && <p className="hc-caption">Error {error.digest}</p>}
      <Button onClick={retry}>Try again</Button>
    </div>
  );
}
