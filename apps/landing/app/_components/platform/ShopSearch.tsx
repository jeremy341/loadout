"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { FindLine } from "@/components/ui/FindLine";
import { PaperSelect } from "@/components/ui/PaperSelect";
import { SHOP_QUERY_MAX, SHOP_SORT_LABELS, SHOP_SORTS, parseShopQuery, shopHref, type ShopQuery } from "@/lib/platform/shop";
import "./filter-rows.css";
import "./shop.css";

// The find line of the Shop: a search box with a quiet Search button, the sort order, "Affordable only" and the Saved link. Typing
// and sorting update the address on their own (the page still works as a plain GET form).
export function ShopSearch({ query, savedCount }: Readonly<{ query: ShopQuery; savedCount: number }>) {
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
      action="/dashboard/shop"
      method="get"
      defaultValue={query.q}
      maxLength={SHOP_QUERY_MAX}
      placeholder="Find an item"
      aria-busy={pending}
      onSubmit={() => { if (timer.current) clearTimeout(timer.current); }}
      inputProps={{ onChange: onInput }}
      saved={{ href: "/dashboard/orders?tab=wishlist", count: savedCount }}
    >
      <PaperSelect className="pf-shop-sort" label="Sort" name="sort" defaultValue={query.sort} onChange={onSort}>
        {SHOP_SORTS.map((sort) => <option key={sort} value={sort}>{SHOP_SORT_LABELS[sort]}</option>)}
      </PaperSelect>
      <Link className="pf-filter-toggle" href={shopHref({ ...query, afford: !query.afford })} aria-current={query.afford ? "true" : undefined} scroll={false}>
        Affordable only
      </Link>
      {query.tag ? <input type="hidden" name="tag" value={query.tag.toLowerCase()} /> : null}
      {query.afford ? <input type="hidden" name="afford" value="1" /> : null}
    </FindLine>
  );
}
