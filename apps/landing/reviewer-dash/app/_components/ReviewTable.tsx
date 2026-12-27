"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { queueWaitSince } from "@/reviewer-dash/lib/queueWait";
import { hasCurrentFirstPass } from "@/reviewer-dash/lib/reviewCycleDisplay";
import type { ShippedProject } from "@/reviewer-dash/lib/db";
import type { QueueLock } from "@/reviewer-dash/lib/reviewAssignment";
import { TrackBadge, StatusBadge, TypeBadge, BeaconBadge } from "@/reviewer-dash/app/_components/ProjectBadges";
import type { Track } from "@/lib/platform/progress";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { isAllowedImageSrc } from "@/reviewer-dash/lib/safeUrl";
import { projectInitial, thumbTone } from "@/reviewer-dash/lib/projectThumb";
import { RowSelect, SelectAllBox } from "@/reviewer-dash/app/_components/MassSelect";
import { Badge, EmptyRow, Mono, Muted, Table } from "@/reviewer-dash/app/_ui/ui";
import "@/reviewer-dash/app/_ui/review-queue.css";

function fmtHM(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function waited(iso: string | null): string {
  if (!iso) return "-";
  const d = Math.max(0, Date.now() - new Date(iso).getTime());
  const days = Math.floor(d / 86_400_000);
  if (days >= 1) return `${days}d`;
  return `${Math.floor(d / 3_600_000)}h`;
}

const reviewedOn = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "-";

// A click on a link, or one that asks for a new tab or window, is the browser's to handle: the row must not move this tab too.
export function opensRow(event: { defaultPrevented: boolean; button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; target: unknown }): boolean {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;
  return !(event.target as { closest?: (selector: string) => unknown } | null)?.closest?.("a");
}

// The queue's project list. Renders a bare table: callers put it inside a
// <Card padding="flush"> (or a Details) with their own header.
export function ReviewTable({
  rows,
  handles,
  emptyLabel = "Nothing here.",
  makerLinks = false,
  selectName,
  locks,
  flaggedIds,
  erasure,
  reviewed = false,
  teamSizes,
}: {
  /** project id -> how many people are on it, for the "Team of" badge. */
  teamSizes?: Record<number, number>;
  rows: ShippedProject[];
  handles: Map<string, string>;
  emptyLabel?: string;
  /** Link each maker to their builder page. Owners only: /players is theirs. */
  makerLinks?: boolean;
  /** Adds a checkbox column whose ticked rows submit under this field name
   * (the table must sit inside a <form>). */
  selectName?: string;
  /** project id -> why the row can't be opened. Locked rows stay visible but
   * aren't clickable (first-pass queue only, see openableQueueIds). */
  locks?: Record<number, QueueLock>;
  flaggedIds?: number[];
  /** project id -> the day account erasure completes, for a held or disputed ship an erasing builder is on (ErasureNotice.tsx). */
  erasure?: Record<number, string>;
  /** Ships that already have a verdict: show when it was given instead of a wait that would keep counting. */
  reviewed?: boolean;
}) {
  const router = useRouter();
  // claimedBy is a bare handle: show the reviewer name.
  const claimer = (id: string) => handles.get(id) ?? "someone";
  // Only lists mixing in second_review rows have a first-pass reviewer to
  // show, so skip the column instead of rendering it always empty.
  const showFirstPass = rows.some(hasCurrentFirstPass);
  const headers = [
    ...(selectName ? [<SelectAllBox key="select" />] : []),
    "Project",
    "Maker",
    "Status",
    ...(showFirstPass ? ["First pass"] : []),
    reviewed ? "Reviewed" : "Waiting",
  ];

  return (
    <div className="rq">
    <Table headers={headers}>
      {rows.map((p) => {
        // Never the legal name: these rows are client props, and the queue
        // queries don't select real_name (see QUEUE_SELECT, lib/db.ts).
        const maker =
          (p.users?.slack_id && handles.get(p.users.slack_id)) || p.users?.display_name || p.users?.slack_id || p.user_id;
        const href = `/review/${p.id}`;
        const lock = locks?.[Number(p.id)];
        const lockLabel = !lock
          ? null
          : `Reserved for ${lock.assignee ?? "the reviewer who asked for changes"}${
              lock.until
                ? ` until ${new Date(lock.until).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`
                : ""
            }`;
        return (
          <tr
            key={p.id}
            className={lock ? "cursor-not-allowed opacity-60" : "cursor-pointer"}
            onClick={lock ? undefined : (event) => { if (opensRow(event)) router.push(href); }}
            title={lockLabel ?? undefined}
          >
            {selectName && (
              <td data-col="select" onClick={(e) => e.stopPropagation()}>
                <RowSelect id={String(p.id)} name={selectName} label={`Select ${p.name}`} />
              </td>
            )}
            {/* A real anchor over the Project cell keeps ctrl/middle-click and
                keyboard navigation working; the row's onClick covers the rest.
                The overlay is scoped to this <td> because position:relative on
                a <tr> isn't a reliable containing block across browsers. */}
            <td className="relative" data-col="project">
              {!lock && <Link data-list-row href={href} prefetch={false} aria-label={p.name} className="absolute inset-0 z-10" />}
              <div className="flex min-w-0 items-center gap-3">
                {isAllowedImageSrc(p.image_url) ? (
                  <img
                    src={p.image_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 shrink-0 rounded-md border border-[var(--border)] object-cover"
                  />
                ) : (
                  <span className="rv-thumb" data-tone={thumbTone(p.track)} aria-hidden="true">
                    {projectInitial(p.name)}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-bold">{p.name}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Muted className="text-xs">
                      <Mono>#{p.id}</Mono>
                    </Muted>
                    {lockLabel && <Badge icon="private">{lockLabel}</Badge>}
                    <TrackBadge track={p.track as Track | null | undefined} projectId={Number(p.id)} />
                    <TypeBadge type={p.project_type} />
                    {p.is_game && <Badge tone="purple">Game</Badge>}
                    {p.is_peak && <BeaconBadge />}
                    {p.final_resubmit && <Badge tone="warning">Final resubmit</Badge>}
                  </div>
                </div>
              </div>
            </td>
            <td data-col="maker">
              {makerLinks ? (
                <Link
                  href={`/players/${p.user_id}`}
                  prefetch={false}
                  className="hc-link block max-w-[220px] truncate"
                  onClick={(e) => e.stopPropagation()}
                >
                  {maker}
                </Link>
              ) : (
                <span className="block max-w-[220px] truncate">{maker}</span>
              )}
            </td>
            <td data-col="status">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge status={p.status} />
                {Number(p.prior_approved_hours) > 0 && !reviewed && <Badge tone="info">Update</Badge>}
                {(teamSizes?.[Number(p.id)] ?? 1) > 1 && <Badge>Team of {teamSizes![Number(p.id)]}</Badge>}
                {flaggedIds?.includes(Number(p.id)) && <Badge tone="warning">Integrity flag</Badge>}
                {p.own && <Badge tone="warning">Yours</Badge>}
                {erasure?.[Number(p.id)] && (
                  <span title="A builder on this ship asked for erasure. Settle the ship first: erasure is not delayed for it.">
                    <Badge tone="danger">{`Erasure ${erasure[Number(p.id)]}`}</Badge>
                  </span>
                )}
                {p.hold_at && (
                  <span title={p.hold_reason || "On hold"}>
                    <Badge icon="private">On hold</Badge>
                  </span>
                )}
                {p.claimedBy && (
                  <span
                    title={`${claimer(p.claimedBy)} opened this for review in the last 30 minutes. You can still open it, but you can't grade it while their claim is live.`}
                  >
                    <Badge tone="info" icon="view">
                      <span className="inline-flex min-w-0 max-w-[13rem] items-center gap-1">
                        <span className="min-w-0 truncate">{claimer(p.claimedBy)}</span>
                        <span className="shrink-0">is reviewing</span>
                      </span>
                    </Badge>
                  </span>
                )}
              </div>
            </td>
            {showFirstPass && (
              <td data-col="first">
                {hasCurrentFirstPass(p) ? (
                  <>
                    <span className="block max-w-[180px] truncate">{staffName(p.first_pass_by, "-")}</span>
                    {p.first_pass_at && (
                      <Muted className="block text-xs">
                        <span title={new Date(p.first_pass_at).toUTCString()}>
                          {new Date(p.first_pass_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}
                        </span>
                      </Muted>
                    )}
                  </>
                ) : <Muted>-</Muted>}
              </td>
            )}
            <td className="whitespace-nowrap" data-col="wait">
              <div className="font-bold">{reviewed ? reviewedOn(p.reviewed_at) : waited(queueWaitSince(p))}</div>
              <Muted className="text-xs">
                {/* After a first pass the figure is what was kept, not what was logged. */}
                {fmtHM(p.hours)} {p.status === "second-pass" ? "to credit" : "logged"}
              </Muted>
            </td>
          </tr>
        );
      })}
      {rows.length === 0 && <EmptyRow colSpan={headers.length} title={emptyLabel} icon="checkmark" />}
    </Table>
    </div>
  );
}
