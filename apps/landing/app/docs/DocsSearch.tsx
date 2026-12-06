"use client";

import MiniSearch from "minisearch";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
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
      <label className="docs-search-label" htmlFor="docs-search-input">Search</label>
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
