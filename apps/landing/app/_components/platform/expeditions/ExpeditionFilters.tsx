"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type FormEvent } from "react";
import { FindLine } from "@/components/ui/FindLine";
import { PaperSelect } from "@/components/ui/PaperSelect";
import { EXPEDITIONS_QUERY_MAX, expeditionsHref, parseExpeditionsQuery } from "@/lib/platform/expeditions";

// The two controls of the Expeditions list: one search box and one track select, in the find line. One GET form, so Enter or
// the Search button works with no script (?q=&track=). With script, the form goes to the tidy address (empty parts left
// out) and picking a track sends it at once. The page below is the only list of results.
export function ExpeditionFilters({ q, track, tracks }: Readonly<{ q: string; track: string; tracks: readonly { value: string; label: string }[] }>) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);

  // Back, forward and the Clear link copy the address into the fields. The form is not re-keyed on a new address, so the
  // track select keeps focus after a pick.
  useEffect(() => {
    const fields = form.current?.elements;
    if (!fields) return;
    (fields.namedItem("q") as HTMLInputElement).value = q;
    (fields.namedItem("track") as HTMLSelectElement).value = track;
  }, [q, track]);

  function go(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = parseExpeditionsQuery({ q: String(data.get("q") ?? ""), track: String(data.get("track") ?? "") });
    router.push(expeditionsHref({ q: next.q, track: next.track }));
  }

  return (
    <FindLine
      ref={form}
      className="ex-find"
      label="Search"
      action="/dashboard/shop/expeditions"
      aria-label="Expeditions"
      onSubmit={go}
      name="q"
      defaultValue={q}
      maxLength={EXPEDITIONS_QUERY_MAX}
      hint="Search by a name, a skill or a step."
    >
      <PaperSelect label="Track" name="track" defaultValue={track} onChange={() => form.current?.requestSubmit()}>
        <option value="">All tracks</option>
        {tracks.map((entry) => (
          <option key={entry.value} value={entry.value}>
            {entry.label}
          </option>
        ))}
      </PaperSelect>
    </FindLine>
  );
}
