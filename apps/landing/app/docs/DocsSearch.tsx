"use client";

import MiniSearch from "minisearch";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent, MouseEvent } from "react";
import { nextResultIndex } from "./search-keys";
import { docsSearchOptions } from "./search-options";

type SearchDocument = { id: string; title: string; heading: string; snippet: string; url: string; text: string };
type SearchHit = Pick<SearchDocument, "title" | "heading" | "snippet" | "url">;

// onNavigate runs when a result is opened, so the public phone drawer can close over the page it leads to.
export function DocsSearch({ onNavigate }: { onNavigate?: () => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [focused, setFocused] = useState(false);
  const indexRef = useRef<MiniSearch<SearchDocument> | null>(null);
  const loadingRef = useRef<Promise<MiniSearch<SearchDocument>> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryRef = useRef("");
  const requestIdRef = useRef(0);

  const loadIndex = useCallback(async (retry = false) => {
    if (indexRef.current) return indexRef.current;
    if (loadingRef.current && !retry) return loadingRef.current;
    setStatus("loading");
    const request = fetch("/docs/search-index.json", { headers: { Accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) throw new Error("Search index request failed");
        const payload = await response.json() as { index: unknown };
        const index = MiniSearch.loadJSON<SearchDocument>(JSON.stringify(payload.index), docsSearchOptions);
        indexRef.current = index;
        setStatus("ready");
        return index;
      })
      .catch((error: unknown) => {
        loadingRef.current = null;
        setStatus("error");
        throw error;
      });
    loadingRef.current = request;
    return request;
  }, []);

  const runSearch = useCallback(async (value: string, retry = false) => {
    const requestId = ++requestIdRef.current;
    const normalized = value.trim();
    if (!normalized && !retry) {
      setHits([]);
      return;
    }
    try {
      const index = await loadIndex(retry);
      if (requestId !== requestIdRef.current || queryRef.current.trim() !== normalized) return;
      const results = index.search(normalized, docsSearchOptions.searchOptions).map((result) => ({
        title: String(result.title ?? ""),
        heading: String(result.heading ?? ""),
        snippet: String(result.snippet ?? ""),
        url: String(result.url ?? ""),
      }));
      setHits(results.slice(0, 8));
    } catch {
      setHits([]);
    }
  }, [loadIndex]);

  function onChange(value: string) {
    queryRef.current = value;
    setQuery(value);
    setFocused(true);
    setStatus(indexRef.current ? "ready" : status);
    void runSearch(value);
  }

  function clearSearch() {
    requestIdRef.current++;
    queryRef.current = "";
    setQuery("");
    setHits([]);
    setStatus(indexRef.current ? "ready" : "idle");
  }

  // "/" jumps to the search, as on most docs sites, unless the person is already typing somewhere or holds a modifier key.
  useEffect(() => {
    function onSlash(event: globalThis.KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName))) return;
      event.preventDefault();
      inputRef.current?.focus();
    }
    document.addEventListener("keydown", onSlash);
    return () => document.removeEventListener("keydown", onSlash);
  }, []);

  function clearFromButton() {
    clearSearch();
    inputRef.current?.focus();
  }

  function focusResult(index: number) {
    if (index < 0) inputRef.current?.focus();
    else document.getElementById(`docs-search-result-${index}`)?.focus();
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && hits.length) {
      event.preventDefault();
      focusResult(0);
    }
  }

  // Escape closes the list from anywhere inside the search and goes no further, so a phone drawer around it stays open.
  // With an empty field the key is left alone and closes the drawer as usual.
  function onSearchKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" || queryRef.current === "") return;
    event.preventDefault();
    event.stopPropagation();
    clearSearch();
    inputRef.current?.focus();
  }

  function onResultKeyDown(event: KeyboardEvent<HTMLAnchorElement>, index: number) {
    const next = nextResultIndex(event.key, index, hits.length);
    if (next === null) return;
    event.preventDefault();
    focusResult(next);
  }

  // The list closes when focus leaves the search, and stays open while focus moves between the field and the results.
  function onSearchBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
  }

  // Some browsers do not focus a link on mouse down. Keeping focus where it is stops the list closing before the click lands.
  function onResultMouseDown(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button === 0) event.preventDefault();
  }

  function onResultClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    clearSearch();
    setFocused(false);
    // After a click or tap, let go of the field so a phone keyboard closes.
    if (event.detail > 0) inputRef.current?.blur();
    onNavigate?.();
  }

  function retry() {
    // The button goes away while the index reloads, so focus moves to the field first; leaving the search still closes the list.
    inputRef.current?.focus();
    loadingRef.current = null;
    void runSearch(query, true);
  }

  const feedback = status === "loading" ? "Loading search index…"
    : status === "error" ? "Search is unavailable. Try again."
      : query.trim() && status === "ready" ? hits.length ? `${hits.length} result${hits.length === 1 ? "" : "s"}` : "No matching guides."
        : "Search public guides by topic or heading.";
  // The idle hint is visually hidden (docs.css); status messages (loading, results, errors) stay visible.
  const idle = feedback === "Search public guides by topic or heading.";

  return <div className="docs-search" onFocus={() => setFocused(true)} onBlur={onSearchBlur} onKeyDown={onSearchKeyDown}>
    <div className="docs-search-box">
      <label className="docs-search-icon" htmlFor="docs-search-input" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="20" height="20" shapeRendering="crispEdges" focusable="false"><path fill="currentColor" d="M5 1h5v1h2v1h1v2h1v5h-1v1h-1v1h-1v1H9v1H5v-1H3v-1H2v-2H1V5h1V3h1V2h2zm0 2v1H4v1H3v4h1v1h1v1h4v-1h1v-1h1V5h-1V4h-1V3zm6 8h2v1h1v1h1v1h1v1h-2v-1h-1v-1h-1v-1h-1z" /></svg>
      </label>
      <input
        ref={inputRef}
        id="docs-search-input"
        type="search"
        role="searchbox"
        aria-label="Search documentation"
        value={query}
        onFocus={() => { if (status === "idle") void loadIndex().catch(() => undefined); }}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onInputKeyDown}
        placeholder="Search topics"
        aria-describedby="docs-search-feedback"
      />
      {query
        ? <button className="docs-search-clear" type="button" aria-label="Clear search" onClick={clearFromButton}>
          <svg viewBox="0 0 8 8" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false"><path fill="currentColor" d="M0 0h1v1H0zM7 0h1v1h-1zM1 1h1v1H1zM6 1h1v1h-1zM2 2h1v1H2zM5 2h1v1h-1zM3 3h1v1H3zM4 3h1v1h-1zM4 4h1v1H4zM3 4h1v1h-1zM5 5h1v1H5zM2 5h1v1h-1zM6 6h1v1H6zM1 6h1v1h-1zM7 7h1v1H7zM0 7h1v1h-1z" /></svg>
        </button>
        : <kbd className="docs-search-key" aria-hidden="true">/</kbd>}
    </div>
    <p className={idle ? "docs-search-feedback docs-search-idle" : "docs-search-feedback"} id="docs-search-feedback" aria-live="polite">{feedback}</p>
    {status === "error" && <button className="docs-search-retry" type="button" onClick={retry}>Retry search</button>}
    {focused && hits.length > 0 && <ul className="docs-search-results" id="docs-search-results" aria-label="Search results" tabIndex={-1}>
      {hits.map((hit, index) => <li key={`${hit.url}:${hit.heading}`}>
        <Link id={`docs-search-result-${index}`} href={hit.url} onKeyDown={(event) => onResultKeyDown(event, index)} onMouseDown={onResultMouseDown} onClick={onResultClick}>
          <strong>{hit.title}</strong>
          {hit.heading ? <span className="docs-search-hit-heading">{hit.heading}</span> : null}
          {hit.snippet ? <span className="docs-search-hit-excerpt">{hit.snippet}</span> : null}
        </Link>
      </li>)}
    </ul>}
  </div>;
}
