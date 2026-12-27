"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { ListPager } from "@/reviewer-dash/app/_components/ListPager";
import { nextOpenTicket } from "@/reviewer-dash/lib/nextTicket";
import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Badge, Button, Callout, Card, EmptyState, Icon, Input, Muted, Textarea } from "@/reviewer-dash/app/_ui/ui";

interface Ticket {
  msg_ts: string;
  description: string;
  status: string;
  opened_by_slack_id: string;
  opened_by_name?: string | null;
  permalink: string | null;
}

interface ThreadMsg {
  ts: string;
  text: string;
  name: string;
  avatar: string | null;
  isBot: boolean;
}

type Status = "open" | "all" | "closed";

type ListSlot = { page: number; pages: number; per: number; total: number };

function relTime(slackTs: string): string {
  const d = Date.now() - parseFloat(slackTs) * 1000;
  const m = Math.floor(d / 60000);
  const h = Math.floor(m / 60);
  const dy = Math.floor(h / 24);
  if (dy > 0) return `${dy}d`;
  if (h > 0) return `${h}h`;
  if (m > 0) return `${m}m`;
  return "< 1m";
}

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Escapes first, then adds a small set of formatting tags (bold, italic, code, @handle), so the HTML is safe.
function fmtSlack(t: string): string {
  return esc(t ?? "")
    .replace(/\*(.+?)\*/g, "<strong>$1</strong>")
    .replace(/_(.+?)_/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, '<code class="hc-code">$1</code>')
    .replace(/&lt;@([A-Z0-9]+)(?:\|[^&]+)?&gt;/g, '<span class="hc-muted font-bold">@$1</span>')
    .replace(/\n/g, "<br>");
}

// Error pages (a proxy 502, a crashed route) aren't JSON. Never let a parse
// error leak into the UI as "Unexpected token <".
async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function errorText(data: Record<string, unknown>, fallback: string): string {
  return typeof data.error === "string" && data.error ? data.error : fallback;
}

// The open ticket is in the address (?t=) and its unsent reply in this tab's storage, so a reload or a shared link keeps them.
const draftKey = (ts: string) => `loadout-ticket-draft:${ts}`;

function showInAddress(value: string | null, key: "t" | "page" | "status" | "q" = "t") {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", url);
}

const THREAD_POLL_MS = 5000;
const THREAD_POLL_MAX_MS = 5 * 60 * 1000;

const TABS: { key: Status; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "all", label: "All" },
  { key: "closed", label: "Resolved" },
];

export function TicketsClient() {
  // The list's page is in the address, so the pager's links and a reload keep it.
  const query = useSearchParams();
  const page = query?.get("page") ?? "1";
  const router = useRouter();
  const [slot, setSlot] = useState<ListSlot | null>(null);
  // The open ticket as its own read gives it, for when the listed page or tab does not hold it.
  const [linked, setLinked] = useState<Ticket | null>(null);
  // The tab and the search are in the address too, so a reload, a shared link and the pager keep them.
  const [status, setStatus] = useState<Status>(() => TABS.find((tab) => tab.key === query?.get("status"))?.key ?? "open");
  const [search, setSearch] = useState(() => query?.get("q") ?? "");
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [listError, setListError] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [thread, setThread] = useState<ThreadMsg[] | null>(null);
  const [threadIssue, setThreadIssue] = useState<"gone" | "error" | null>(null);
  const [draft, setDraft] = useState("");
  const [rowStatus, setRowStatus] = useState<{ msg: string; kind: "ok" | "err" | "" }>({
    msg: "",
    kind: "",
  });
  const [busy, setBusy] = useState(false);
  // The thread opens at its newest message and follows new ones.
  const threadBox = useRef<HTMLDivElement>(null);
  // A new message does not pull someone who has scrolled up to read.
  const shownThread = useRef<string | null>(null);
  useEffect(() => {
    const box = threadBox.current;
    if (!box || thread === null) return;
    const opened = shownThread.current !== expanded;
    shownThread.current = expanded;
    if (opened || box.scrollHeight - box.scrollTop - box.clientHeight < 160) box.scrollTop = box.scrollHeight;
  }, [expanded, thread]);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadTickets = useCallback(async () => {
    const params = new URLSearchParams({ status, page });
    if (search.trim()) params.set("search", search.trim());
    try {
      const res = await fetch(`/api/tickets?${params}`);
      // The list endpoint uses 404 for denied access. Let the page and proxy handle it.
      if (res.status === 401 || res.status === 404 || res.redirected) {
        window.location.reload();
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await readJson(res);
      setTickets(Array.isArray(data.tickets) ? (data.tickets as Ticket[]) : []);
      setSlot(typeof data.total === "number" ? (data as unknown as ListSlot) : null);
      setListError(false);
    } catch {
      setTickets((prev) => prev ?? []);
      setListError(true);
    }
  }, [status, search, page]);

  useEffect(() => {
    setTickets(null);
    loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    const id = setInterval(loadTickets, 30000);
    return () => clearInterval(id);
  }, [loadTickets]);

  // Resolves to the HTTP status (0 on a network error) so the poller can tell
  // "gone for good" (4xx) apart from "try again later" (5xx).
  const loadThread = useCallback(async (ts: string, silent = false): Promise<number> => {
    if (!silent) {
      setThread(null);
      setThreadIssue(null);
    }
    try {
      const res = await fetch(`/api/tickets/${ts}/thread`);
      if (res.status === 401 || res.redirected) {
        window.location.reload();
        return res.status;
      }
      if (res.status === 404) {
        setThread([]);
        setThreadIssue("gone");
        return res.status;
      }
      if (!res.ok) {
        // Keep whatever was already on screen during a polling hiccup.
        if (!silent) {
          setThread([]);
          setThreadIssue("error");
        }
        return res.status;
      }
      const data = await readJson(res);
      setThread(Array.isArray(data.messages) ? (data.messages as ThreadMsg[]) : []);
      setLinked((data.ticket as Ticket | undefined) ?? null);
      setThreadIssue(null);
      return res.status;
    } catch {
      if (!silent) {
        setThread([]);
        setThreadIssue("error");
      }
      return 0;
    }
  }, []);

  useEffect(() => {
    const ts = new URL(window.location.href).searchParams.get("t");
    if (!ts || !/^[0-9.]+$/.test(ts)) return;
    setExpanded(ts);
    setDraft(sessionStorage.getItem(draftKey(ts)) ?? "");
    loadThread(ts);
  }, [loadThread]);

  useEffect(() => {
    if (!expanded) return;
    let delay = THREAD_POLL_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let stopped = false;

    const schedule = () => {
      if (!stopped && !document.hidden) timer = setTimeout(tick, delay);
    };
    const tick = async () => {
      timer = undefined;
      inFlight = true;
      const status = await loadThread(expanded, true);
      inFlight = false;
      if (status >= 400 && status < 500) {
        stopped = true;
        return;
      }
      delay = status >= 200 && status < 300 ? THREAD_POLL_MS : Math.min(delay * 2, THREAD_POLL_MAX_MS);
      schedule();
    };
    const onVisibility = () => {
      if (document.hidden) {
        clearTimeout(timer);
        timer = undefined;
      } else if (!timer && !inFlight && !stopped) {
        tick();
      }
    };

    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [expanded, loadThread]);

  function toggle(ts: string) {
    setRowStatus({ msg: "", kind: "" });
    if (expanded === ts) {
      setExpanded(null);
      setThread(null);
      showInAddress(null);
      return;
    }
    setExpanded(ts);
    showInAddress(ts);
    setDraft(sessionStorage.getItem(draftKey(ts)) ?? "");
    loadThread(ts);
  }

  // Opens the ticket after a resolved one and puts the keyboard on its row, so j and k carry on from there.
  function moveOn(next: Ticket, notice: string) {
    toggle(next.msg_ts);
    setRowStatus({ msg: notice, kind: "ok" });
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-ticket="${next.msg_ts}"]`)?.focus());
  }

  async function resolve(ts: string, next: Ticket | null = null) {
    setBusy(true);
    try {
      const res = await fetch(`/api/tickets/${ts}/resolve`, { method: "POST" });
      const data = await readJson(res);
      if (res.ok && data.ok) {
        const notice = typeof data.notice === "string" && data.notice ? data.notice : null;
        setRowStatus({ msg: notice ?? (data.alreadyClosed ? "Already resolved" : "Resolved"), kind: "ok" });
        // The thread first: it carries the ticket, which keeps the row and this message on screen once the list drops it.
        if (next) moveOn(next, notice ?? "Resolved. This is the next open ticket.");
        else await loadThread(ts, true);
        loadTickets();
        // The header count and the figures above are drawn on the server.
        router.refresh();
      } else {
        setRowStatus({ msg: errorText(data, "Couldn't resolve the ticket. Try again in a moment."), kind: "err" });
      }
    } catch {
      setRowStatus({ msg: "Couldn't reach the server. Check your connection and try again.", kind: "err" });
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(ts: string) {
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/tickets/${ts}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await readJson(res);
      if (res.ok && data.ok) {
        setDraft("");
        sessionStorage.removeItem(draftKey(ts));
        setRowStatus({ msg: "Sent", kind: "ok" });
        loadThread(ts, true);
      } else {
        setRowStatus({ msg: errorText(data, "Couldn't send the reply. Try again in a moment."), kind: "err" });
      }
    } catch {
      setRowStatus({ msg: "Couldn't reach the server. Check your connection and try again.", kind: "err" });
    } finally {
      setBusy(false);
    }
  }

  // The open ticket leads the list when this page of this tab does not hold it (a shared link, or one just resolved).
  const extra = expanded && linked?.msg_ts === expanded && tickets && !tickets.some((t) => t.msg_ts === expanded) ? linked : null;
  const shown = tickets ? (extra ? [extra, ...tickets] : tickets) : null;
  const missing = expanded !== null && threadIssue === "gone" && tickets !== null && !tickets.some((t) => t.msg_ts === expanded);
  const toFirstPage = () => showInAddress(null, "page");
  const upNext = expanded && shown ? nextOpenTicket(shown, expanded) : null;

  return (
    <>
    <Card padding="flush">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="hc-segmented w-fit" role="group" aria-label="Filter tickets by status">
          <SlidingPill id="ticket-status" />
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={status === t.key}
              className="hc-segmented-item px-3"
              onClick={() => {
                toFirstPage();
                showInAddress(t.key === "open" ? null : t.key, "status");
                setStatus(t.key);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative w-full max-w-xs">
          <Icon
            glyph="search"
            size={20}
            className="hc-muted pointer-events-none absolute top-1/2 left-2 -translate-y-1/2"
          />
          <Input
            type="search"
            className="hc-input-search"
            defaultValue={search}
            onChange={(e) => {
              const v = e.target.value;
              if (searchTimer.current) clearTimeout(searchTimer.current);
              searchTimer.current = setTimeout(() => {
                toFirstPage();
                showInAddress(v.trim() || null, "q");
                setSearch(v);
              }, 300);
            }}
            placeholder="Search tickets"
            aria-label="Search tickets"
          />
        </div>
      </div>

      {listError && (
        <div className="p-4 pb-0">
          <Callout tone="danger" icon="important">
            Couldn&apos;t load tickets right now. This retries every 30 seconds.
          </Callout>
        </div>
      )}

      {missing && (
        <div className="p-4 pb-0">
          <Callout tone="danger" icon="important">That ticket no longer exists.</Callout>
        </div>
      )}

      {shown === null ? (
        <div role="status" aria-live="polite">
          <EmptyState title="Loading tickets..." icon="message-simple" />
        </div>
      ) : shown.length === 0 ? (
        listError ? null : <EmptyState title="No tickets found" icon="checkmark-all" />
      ) : (
        <ul>
          {shown.map((t, i) => {
            const open = expanded === t.msg_ts;
            return (
              <li key={t.msg_ts} style={i > 0 ? { borderTop: "1px solid var(--border)" } : undefined}>
                <button
                  type="button"
                  data-list-row
                  data-ticket={t.msg_ts}
                  onClick={() => toggle(t.msg_ts)}
                  aria-expanded={open}
                  className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left focus-visible:-outline-offset-2"
                >
                  <Icon glyph={open ? "down-caret" : "right-caret"} size={18} className="hc-muted shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block text-sm font-bold break-words" title={t.description || undefined}>
                      {t.description || "[no text]"}
                    </span>
                    <Muted className="text-xs">Opened by {t.opened_by_name ?? `@${t.opened_by_slack_id}`}</Muted>
                  </span>
                  <Badge tone={t.status === "open" ? "warning" : "success"}>
                    {t.status === "open" ? "Open" : "Resolved"}
                  </Badge>
                  <Muted className="hc-mono w-10 shrink-0 text-right text-xs">{relTime(t.msg_ts)}</Muted>
                </button>

                {open && (
                  <div className="flex flex-col gap-3 px-4 pt-1 pb-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {t.status === "open" && (
                        <Button
                          variant="outline"
                          size="sm"
                          icon="checkmark"
                          onClick={() => resolve(t.msg_ts)}
                          disabled={busy}
                        >
                          Resolve from here
                        </Button>
                      )}
                      {t.status === "open" && upNext && (
                        <Button size="sm" icon="checkmark" onClick={() => resolve(t.msg_ts, upNext)} disabled={busy}>
                          Resolve and next
                        </Button>
                      )}
                    </div>

                    <Card sunken padding="compact">
                      <div ref={threadBox} className="flex max-h-[28rem] flex-col gap-3 overflow-y-auto">
                        {thread === null ? (
                          <Muted className="text-xs"><span role="status">Loading thread...</span></Muted>
                        ) : threadIssue === "gone" ? (
                          <Muted className="text-xs">This ticket&apos;s thread was deleted.</Muted>
                        ) : threadIssue === "error" && thread.length === 0 ? (
                          <Muted className="text-xs">
                            Couldn&apos;t load the thread right now.
                          </Muted>
                        ) : thread.length === 0 ? (
                          <Muted className="text-xs">No messages yet.</Muted>
                        ) : (
                          thread.map((m) => (
                            <div key={m.ts} className="flex gap-2">
                              <Avatar src={m.avatar} size={28} />
                              <div className="min-w-0">
                                <div className="text-xs font-bold">
                                  {m.name}
                                  <Muted className="ml-2 font-normal">{relTime(m.ts)}</Muted>
                                </div>
                                <div
                                  className="text-sm break-words"
                                  dangerouslySetInnerHTML={{ __html: fmtSlack(m.text) }}
                                />
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </Card>

                    {t.status === "open" && (
                      <div className="flex flex-col gap-2">
                        <Textarea
                          value={draft}
                          onChange={(e) => {
                            setDraft(e.target.value);
                            sessionStorage.setItem(draftKey(t.msg_ts), e.target.value);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !busy && draft.trim()) {
                              e.preventDefault();
                              sendReply(t.msg_ts);
                            }
                          }}
                          placeholder="Reply in the thread as you (Ctrl+Enter sends)"
                          aria-label="Reply in the thread"
                          rows={2}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            icon="send-fill"
                            onClick={() => sendReply(t.msg_ts)}
                            disabled={busy || !draft.trim()}
                          >
                            Send reply
                          </Button>
                        </div>
                      </div>
                    )}

                    {rowStatus.msg && (
                      <Callout tone={rowStatus.kind === "err" ? "danger" : "success"}>{rowStatus.msg}</Callout>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
    {slot && <ListPager slot={slot} className="-mt-6" hrefFor={(n) => `/tickets?${new URLSearchParams({ ...(status === "open" ? {} : { status }), ...(search.trim() ? { q: search.trim() } : {}), page: String(n) })}`} />}
    </>
  );
}
