"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { FindLine } from "@/components/ui/FindLine";
import { PaperSelect } from "@/components/ui/PaperSelect";
import { IDEA_QUERY_MAX, normalizeIdeaQuery, type IdeaSort, type IdeaStatus } from "@/lib/platform/ideas";
import { boardHref } from "./idea-href";

const PAUSE_MS = 300;

const SORT_LABEL: Record<IdeaSort, string> = { new: "New", top: "Top", controversial: "Controversial" };

// Searches as you type, replacing the address after a short pause. It is also a plain GET form, so Enter submits it. The order is a
// select in the same line: picking one moves to that address at once (a new history entry, the typed text kept). Controversial is
// offered only when the address already asks for it, so the select never shows a choice the page is not using.
export function IdeaSearch({ query, status, sort }: Readonly<{ query: string; status: IdeaStatus; sort: IdeaSort }>) {
  const router = useRouter();
  const [value, setValue] = useState(query);
  const sent = useRef(query);
  const [pending, startTransition] = useTransition();
  // The picked order shows at once, and typing while that address loads keeps it.
  const [order, setOrder] = useOptimistic(sort);

  // An address change that did not come from this field (a Clear link, a status link, back or forward).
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
      // Picking an order may have sent this text already.
      if (text === sent.current) return;
      sent.current = text;
      startTransition(() => router.replace(boardHref(status, order, text), { scroll: false }));
    }, PAUSE_MS);
    return () => clearTimeout(pause);
  }, [value, status, order, router]);

  function chooseSort(next: IdeaSort) {
    const text = normalizeIdeaQuery(value);
    sent.current = text;
    startTransition(() => {
      setOrder(next);
      router.push(boardHref(status, next, text), { scroll: false });
    });
  }

  const sorts: readonly IdeaSort[] = sort === "controversial" ? ["new", "top", "controversial"] : ["new", "top"];

  return (
    <FindLine
      label="Search ideas"
      hideLabel
      action="/dashboard/ideas"
      inputId="ideas-search"
      aria-busy={pending}
      value={value}
      onValueChange={setValue}
      maxLength={IDEA_QUERY_MAX}
      placeholder="Search ideas"
    >
      {status === "open" ? null : <input type="hidden" name="status" value={status} />}
      <PaperSelect className="pf-id-sort" label="Sort" name="sort" value={order} onChange={(event) => chooseSort(event.target.value as IdeaSort)}>
        {sorts.map((key) => <option key={key} value={key}>{SORT_LABEL[key]}</option>)}
      </PaperSelect>
      <span className="pf-sr" role="status">{pending ? "Searching." : ""}</span>
    </FindLine>
  );
}
