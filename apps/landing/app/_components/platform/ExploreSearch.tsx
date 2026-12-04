"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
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

  // An address change that did not come from this field.
  useEffect(() => {
    if (q !== sent.current) {
      sent.current = q;
      setValue(q);
    }
  }, [q]);

  useEffect(() => {
    const text = value.trim().replace(/\s+/g, " ");
    if (text === sent.current) return;
    const pause = setTimeout(() => {
      if (text === sent.current) return;
      sent.current = text;
      startTransition(() => router.replace(exploreHref({ q: text, track, saved }), { scroll: false }));
    }, PAUSE_MS);
    return () => clearTimeout(pause);
  }, [value, track, saved, router]);

  return (
    <div className="pf-explore-tools">
      <form className="pf-explore-form" method="get" action="/dashboard/explore" role="search" aria-busy={pending}>
        <div className="pf-explore-search-row">
        <label className="pf-sr" htmlFor={inputId}>Search</label>
        <div className="pf-explore-field">
          <Input
            id={inputId}
            className="pf-explore-query"
            type="search"
            name="q"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={EXPLORE_QUERY_MAX}
            placeholder="Search projects or builders"
            autoComplete="off"
            enterKeyHint="search"
            aria-describedby={hintId}
          />
          {value !== "" ? (
            <Button
              variant="ghost"
              className="pf-explore-clear"
              onClick={() => {
                setValue("");
                document.getElementById(inputId)?.focus();
              }}
            >
              Clear
            </Button>
          ) : null}
        </div>
        <Button type="submit" variant="primary" className="pf-explore-submit">
          Search
        </Button>
        </div>
        <Field label={<span className="pf-sr">Filter by track</span>} className="pf-explore-track-field">
          <Select name="track" value={track?.toLowerCase() ?? ""} onChange={(event) => {
            const nextTrack = event.target.value || null;
            const text = value.trim().replace(/\s+/g, " ");
            sent.current = text;
            startTransition(() => router.replace(exploreHref({ q: text, track: nextTrack, saved }), { scroll: false }));
          }}>
            <option value="">All tracks</option>
            {TRACKS.map((item) => <option key={item} value={item.toLowerCase()}>{item}</option>)}
          </Select>
        </Field>
        {saved ? <input type="hidden" name="saved" value="1" /> : null}
        <Link className="pf-filter-toggle pf-explore-saved" href={exploreHref({ q, track, saved: !saved })} aria-current={saved ? "page" : undefined}>
          Saved <span className="pf-explore-chip-count">{savedCount}</span>
        </Link>
        <details className="pf-explore-help">
          <summary>Search tips</summary>
          <p id={hintId} className="pf-explore-hint">Try a name, a builder, or track:tools or by:handle.</p>
        </details>
      </form>
      <span className="pf-sr" role="status" aria-live="polite">{pending ? "Searching." : ""}</span>
    </div>
  );
}
