"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Input } from "@/components/ui/Field";
import { IDEA_QUERY_MAX, normalizeIdeaQuery, type IdeaSort, type IdeaStatus } from "@/lib/platform/ideas";
import { boardHref } from "./idea-href";

const PAUSE_MS = 300;

// Searches as you type, replacing the address after a short pause. It is also a plain GET form, so Enter submits it.
export function IdeaSearch({ query, status, sort }: Readonly<{ query: string; status: IdeaStatus; sort: IdeaSort }>) {
  const router = useRouter();
  const [value, setValue] = useState(query);
  const sent = useRef(query);
  const [pending, startTransition] = useTransition();

  // An address change that did not come from this field (a Clear link, a status or order link).
  useEffect(() => {
    if (query !== sent.current) {
      sent.current = query;
      setValue(query);
    }
  }, [query]);

  useEffect(() => {
    const text = normalizeIdeaQuery(value);
    if (text === sent.current) return;
    const pause = setTimeout(() => {
      sent.current = text;
      startTransition(() => router.replace(boardHref(status, sort, text), { scroll: false }));
    }, PAUSE_MS);
    return () => clearTimeout(pause);
  }, [value, status, sort, router]);

  return (
    <form className="pf-id-search" method="get" action="/dashboard/ideas" role="search" aria-busy={pending}>
      {status === "open" ? null : <input type="hidden" name="status" value={status} />}
      {sort === "new" ? null : <input type="hidden" name="sort" value={sort} />}
      <label className="pf-sr" htmlFor="ideas-search">Search ideas</label>
      <Input id="ideas-search" type="search" name="q" value={value} onChange={(event) => setValue(event.target.value)} maxLength={IDEA_QUERY_MAX} placeholder="Search ideas" autoComplete="off" enterKeyHint="search" />
      <span className="pf-sr" role="status">{pending ? "Searching." : ""}</span>
    </form>
  );
}
