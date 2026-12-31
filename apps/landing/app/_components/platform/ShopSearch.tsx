"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { FindLine } from "@/components/ui/FindLine";
import { PaperSelect } from "@/components/ui/PaperSelect";
import { SHOP_QUERY_MAX, SHOP_SORT_LABELS, SHOP_SORTS, parseShopQuery, shopHref, type ShopQuery } from "@/lib/platform/shop";
import "./shop.css";

// The right half of the Shop's filter row: a search box with a Search button, the sort order and "Can get now". Typing and sorting
// update the address on their own (the page still works as a plain GET form).
export function ShopSearch({ query }: Readonly<{ query: ShopQuery }>) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    const input = form.current?.elements.namedItem("q") as HTMLInputElement | null;
    const sort = form.current?.elements.namedItem("sort") as HTMLSelectElement | null;
    if (input && document.activeElement !== input) input.value = query.q;
    if (sort) sort.value = query.sort;
  }, [query.q, query.sort]);

  function apply() {
    if (!form.current) return;
    const next = parseShopQuery(Object.fromEntries(new FormData(form.current)) as Record<string, string>);
    if (shopHref(next) === shopHref(query)) return;
    start(() => router.replace(shopHref(next), { scroll: false }));
  }

  function onInput() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(apply, 300);
  }

  function onSort() {
    if (timer.current) clearTimeout(timer.current);
    apply();
  }

  return (
    <FindLine
      ref={form}
      className="pf-shop-find"
      label="Find"
      hideLabel
      action="/dashboard/shop"
      method="get"
      defaultValue={query.q}
      maxLength={SHOP_QUERY_MAX}
      placeholder="Find an item"
      aria-busy={pending}
      onSubmit={() => { if (timer.current) clearTimeout(timer.current); }}
      inputProps={{ onChange: onInput }}
    >
      <PaperSelect className="pf-shop-sort" label="Sort" hideLabel name="sort" defaultValue={query.sort} onChange={onSort}>
        {SHOP_SORTS.map((sort) => <option key={sort} value={sort}>{SHOP_SORT_LABELS[sort]}</option>)}
      </PaperSelect>
      <Link className="pf-shop-can" href={shopHref({ ...query, afford: !query.afford })} aria-current={query.afford ? "true" : undefined} scroll={false}>
        Can get now
      </Link>
      {query.tag ? <input type="hidden" name="tag" value={query.tag.toLowerCase()} /> : null}
      {query.afford ? <input type="hidden" name="afford" value="1" /> : null}
    </FindLine>
  );
}
