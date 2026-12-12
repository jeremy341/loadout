"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FindLine } from "@/components/ui/FindLine";
import { PaperSelect } from "@/components/ui/PaperSelect";
import { EXPLORE_QUERY_MAX, exploreHref } from "@/lib/platform/explore";
import { TRACKS } from "@/lib/platform/progress";
import "./filter-rows.css";
import "./explore.css";

// The one search box of Explore, for projects and builders (a word matches a title, a description or a builder's handle;
// track:tools and by:handle work inside the text). A plain GET form, so Enter or the Search button works with no script
// (?q=). With script, typing re-asks the server for the grid after a short pause (the address changes with router.replace, no new
// history entry, no scroll jump) and the grid below is the only list of results.
//
// Props carry the filters of the current page so the chips and the search agree. The component is not re-keyed on a new
// address: the typed text stays, and a change that did not come from typing (a Clear link, a chip) is copied into the field.
const PAUSE_MS = 300;

export function ExploreSearch({ q, track, saved, savedCount }: Readonly<{ q: string; track: string | null; saved: boolean; savedCount: number }>) {
  const router = useRouter();
  const inputId = useId();
  const hintId = useId();
  const [value, setValue] = useState(q);
  const sent = useRef(q);
  const [pending, startTransition] = useTransition();
  // The picked track shows at once, and typing while that address loads keeps it.
  const [shownTrack, setShownTrack] = useOptimistic(track);
  const normalizedValue = value.trim().replace(/\s+/g, " ");

  // An address change that did not come from this field.
  useEffect(() => {
    if (q !== sent.current) {
      sent.current = q;
      setValue(q);
    }
  }, [q]);

  useEffect(() => {
    if (normalizedValue === sent.current) return;
    const pause = setTimeout(() => {
      if (normalizedValue === sent.current) return;
      sent.current = normalizedValue;
      startTransition(() => router.replace(exploreHref({ q: normalizedValue, track: shownTrack, saved }), { scroll: false }));
    }, PAUSE_MS);
    return () => clearTimeout(pause);
  }, [normalizedValue, shownTrack, saved, router]);

  return (
    <div className="pf-explore-tools">
      <FindLine
        label="Search"
        hideLabel
        action="/dashboard/explore"
        aria-busy={pending}
        value={value}
        onValueChange={setValue}
        maxLength={EXPLORE_QUERY_MAX}
        placeholder="Search projects or builders"
        inputId={inputId}
        inputProps={{ "aria-describedby": hintId }}
        saved={{ href: exploreHref({ q: normalizedValue, track: shownTrack, saved: !saved }), count: savedCount, active: saved }}
      >
        {value !== "" ? (
          <Button
            type="button"
            variant="text"
            className="pf-explore-clear"
            onClick={() => {
              setValue("");
              document.getElementById(inputId)?.focus();
            }}
          >
            Clear
          </Button>
        ) : null}
        <PaperSelect
          className="pf-explore-track-select"
          label="Filter by track"
          hideLabel
          name="track"
          value={shownTrack?.toLowerCase() ?? ""}
          onChange={(event) => {
            const nextTrack = event.target.value || null;
            sent.current = normalizedValue;
            startTransition(() => {
              setShownTrack(nextTrack);
              router.replace(exploreHref({ q: normalizedValue, track: nextTrack, saved }), { scroll: false });
            });
          }}
        >
          <option value="">All tracks</option>
          {TRACKS.map((item) => <option key={item} value={item.toLowerCase()}>{item}</option>)}
        </PaperSelect>
        {saved ? <input type="hidden" name="saved" value="1" /> : null}
      </FindLine>
      <p id={hintId} className="pf-explore-hint">Try a name, a builder, or track:tools or by:handle.</p>
      <span className="pf-sr" role="status" aria-live="polite">{pending ? "Searching." : ""}</span>
    </div>
  );
}
