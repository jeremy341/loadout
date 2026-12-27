import "@/reviewer-dash/app/_ui/stacked-table.css";
import { requirePage, can } from "@/reviewer-dash/lib/guard";
import { listProjects, collaboratorsByProject } from "@/reviewer-dash/lib/db";
import { builderNameFor, canReadReviewEvidence, redactBuilderUser } from "@/reviewer-dash/lib/reviewAccess";
import { isSafeUrl } from "@/reviewer-dash/lib/safeUrl";
import { BeaconBadge, TrackBadge } from "@/reviewer-dash/app/_components/ProjectBadges";
import type { Track } from "@/lib/platform/progress";
import {
  Badge,
  ButtonLink,
  Card,
  EmptyRow,
  FilterBar,
  Flash,
  Icon,
  Mono,
  Muted,
  NativeSelect,
  PageHeader,
  Pagination,
  StatusBadge,
  STATUS_LABEL,
  Table,
  TextLink,
  buttonClass,
  formatDate,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

const PER = 25;

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string; page?: string; ok?: string; error?: string; status?: string; track?: string }>;
}) {
  const access = await requirePage("reviewer");
  // Admins see archived projects mixed into the main list; plain reviewers
  // only see active ones.
  const isAdmin = can(access, "owner");
  const { q, view, page, ok, error, status = "", track = "" } = await searchParams;
  const archived = view === "archived";
  // Legal names are for owners/final reviewers only (lib/reviewAccess.ts),
  // stripped here before anything renders.
  const readable = (
    await listProjects(q, {
      archived,
      includeArchived: !archived && isAdmin,
      // Every match, so the count and the last page are true; the page is cut below.
      limit: Number.POSITIVE_INFINITY,
    })
  )
    // Added for the role model (R roles): the list shows what the detail page would open (the viewer's queue).
    .filter((p) => canReadReviewEvidence(access, p))
    .map((p) => ({ ...p, users: redactBuilderUser(access, p.users) }));
  // The menus offer only what the list holds.
  const statuses = [...new Set(readable.map((p) => p.status))].sort();
  const tracks = [...new Set(readable.flatMap((p) => (p.track ? [p.track] : [])))].sort();
  const projects = readable.filter((p) => (!status || p.status === status) && (!track || p.track === track));
  const total = projects.length;
  const pages = Math.max(1, Math.ceil(total / PER));
  const cur = Math.min(Math.max(parseInt(page ?? "1", 10) || 1, 1), pages);
  const start = (cur - 1) * PER;
  const visible = projects.slice(start, start + PER);
  const qp = (n: number) => {
    const params = new URLSearchParams();
    if (archived) params.set("view", "archived");
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (track) params.set("track", track);
    params.set("page", String(n));
    return `/projects?${params.toString()}`;
  };
  const collaborators = await collaboratorsByProject(visible.map((p) => p.id));

  const headers = ["Project", "Status", "Builder", "Links", "Hackatime", "Created"];

  return (
    <div>
      <PageHeader
        title={archived ? "Archived projects" : "Projects"}
        count={total}
        actions={
          <>
            {access.isOwner && (
              <>
              {/* A file download, not a page: next/link would try to render it. */}
              <a href="/api/projects/export" download className={buttonClass("outline", "sm")}>
                <Icon glyph="download" size={18} />
                Export approved (CSV)
              </a>
              </>
            )}
            <ButtonLink
              href={archived ? "/projects" : "/projects?view=archived"}
              variant="outline"
              size="sm"
              icon={archived ? "view-back" : "archive"}
            >
              {archived ? "Active projects" : "View archive"}
            </ButtonLink>
          </>
        }
      />

      <Flash error={error} ok={ok} />

      <FilterBar q={q} placeholder="Search by name or project number">
        {archived && <input type="hidden" name="view" value="archived" />}
        <NativeSelect name="status" aria-label="Status" defaultValue={status} className="w-auto">
          <option value="">Any status</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {STATUS_LABEL[value] ?? value.replaceAll("_", " ").replaceAll("-", " ")}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="track" aria-label="Track" defaultValue={track} className="w-auto">
          <option value="">Any track</option>
          {tracks.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </NativeSelect>
      </FilterBar>

      <Card padding="flush">
        <div className="stk">
        <Table headers={headers}>
          {visible.map((p) => {
            const collabCount = collaborators.get(p.id)?.length ?? 0;
            return (
              <tr key={p.id}>
                <td className="max-w-72">
                  <TextLink href={`/projects/${p.id}`} className="font-bold">
                    {p.name}
                  </TextLink>
                  {p.description && <div className="truncate text-xs hc-muted">{p.description}</div>}
                </td>
                <td>
                  <div className="flex flex-wrap items-center gap-1">
                    <StatusBadge status={p.status} />
                    <TrackBadge projectId={p.id} track={p.track as Track | null | undefined} />
                    {p.is_peak && <BeaconBadge />}
                    {p.archived_at && <Badge>Archived</Badge>}
                  </div>
                </td>
                <td data-label="Builder">
                  {p.users ? (
                    <TextLink href={`/players/${p.user_id}`} className="font-bold">
                      {builderNameFor(access, p.users)}
                    </TextLink>
                  ) : (
                    <Muted>{p.user_id}</Muted>
                  )}
                  {collabCount > 0 && (
                    <div className="text-xs hc-muted">
                      +{collabCount} teammate{collabCount === 1 ? "" : "s"}
                    </div>
                  )}
                </td>
                <td data-label="Links">
                  <div className="inline-flex gap-3 align-middle">
                    {isSafeUrl(p.repo_url) && (
                      <TextLink href={p.repo_url} external>
                        Repo
                      </TextLink>
                    )}
                    {isSafeUrl(p.demo_url) && (
                      <TextLink href={p.demo_url} external>
                        Demo
                      </TextLink>
                    )}
                    {!isSafeUrl(p.repo_url) && !isSafeUrl(p.demo_url) && <Muted>-</Muted>}
                  </div>
                </td>
                <td className="text-sm" data-label="Hackatime">
                  {p.hackatime_projects?.length ? p.hackatime_projects.join(", ") : <Muted>-</Muted>}
                </td>
                <td data-label="Created">
                  <Muted>
                    <Mono>{formatDate(p.created_at)}</Mono>
                  </Muted>
                </td>
              </tr>
            );
          })}
          {projects.length === 0 && (
            <EmptyRow colSpan={headers.length} title="No projects found" icon="search">
              Try a different search.
            </EmptyRow>
          )}
        </Table>
        </div>
      </Card>
      {total > 0 && (
        <p className="hc-caption mt-3 text-sm">
          Showing {start + 1} to {Math.min(start + PER, total)} of {total}
        </p>
      )}
      <Pagination page={cur} totalPages={pages} hrefFor={qp} />
    </div>
  );
}
