"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

// Copies the profile address and announces either success or failure for two seconds.
export function ProfileShare() {
  const [result, setResult] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const share = async () => {
    let next: "copied" | "failed";
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}`);
      next = "copied";
    } catch {
      next = "failed";
    }
    setResult(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setResult("idle"), 2000);
  };

  return (
    <>
      <Button variant="secondary" onClick={share}>
        {result === "copied" ? "Link copied!" : result === "failed" ? "Copy failed" : "Copy profile link"}
      </Button>
      <span className="pf-sr" role="status">
        {result === "copied" ? "Link copied" : result === "failed" ? "Could not copy the link. Copy it from your address bar." : ""}
      </span>
    </>
  );
}
