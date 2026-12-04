"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { SHOP_QUERY_MAX, SHOP_SORT_LABELS, SHOP_SORTS, parseShopQuery, shopHref, type ShopQuery } from "@/lib/platform/shop";
import "./filter-rows.css";
import "./shop.css";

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
    <form ref={form} className="pf-shop-search" method="get" action="/dashboard/shop" role="search" aria-busy={pending} onSubmit={() => { if (timer.current) clearTimeout(timer.current); }}>
      <div className="pf-shop-search-row">
        <div className="pf-shop-query">
          <Field label={<span className="pf-sr">Search the shop</span>} id="shop-q" className="pf-shop-field">
            <Input
              className="pf-shop-input"
              type="search"
              name="q"
              defaultValue={query.q}
              maxLength={SHOP_QUERY_MAX}
              placeholder="Find an item"
              autoComplete="off"
              onChange={onInput}
            />
          </Field>
          <Button type="submit" variant="primary">Search</Button>
        </div>
        <Field label={<span className="pf-sr">Sort items</span>} id="shop-sort" className="pf-shop-sort-field">
          <Select name="sort" defaultValue={query.sort} onChange={onSort}>
            {SHOP_SORTS.map((sort) => <option key={sort} value={sort}>{SHOP_SORT_LABELS[sort]}</option>)}
          </Select>
        </Field>
        <Link className="pf-filter-toggle" href={shopHref({ ...query, afford: !query.afford })} aria-current={query.afford ? "true" : undefined} scroll={false}>
          Affordable only
        </Link>
        {query.tag ? <input type="hidden" name="tag" value={query.tag.toLowerCase()} /> : null}
        {query.afford ? <input type="hidden" name="afford" value="1" /> : null}
      </div>
    </form>
  );
}
