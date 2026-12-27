import { notFound } from "next/navigation";
import { can, requirePage } from "@/reviewer-dash/lib/guard";
import { LOG_LABEL, LOG_TONE } from "@/reviewer-dash/lib/moderationLabels";
import { banIsActive, getPlayer, pageReportsAgainst } from "@/reviewer-dash/lib/db";
import { creditFor, USD_PER_TEN_ORE } from "@/lib/platform/review";
import { builderTotals } from "@/lib/platform/builder-totals";
import { builderHistory } from "@/lib/platform/builder-history";
import { impersonationEnabled } from "@/lib/platform/impersonation";
import { banLength } from "@/reviewer-dash/lib/sample/moderation-data";
import { slackHandles } from "@/reviewer-dash/lib/slack";
import { isSafeUrl } from "@/reviewer-dash/lib/safeUrl";
import { fetchHackatimeReportForPlayer } from "@/reviewer-dash/lib/hackatime";
import { emptyHackatimeReport } from "@/reviewer-dash/lib/hackatimeEvidence";
import { ListPager } from "@/reviewer-dash/app/_components/ListPager";
import { HackatimePanel } from "@/reviewer-dash/app/_components/HackatimePanel";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/reviewerSamples";
import { BuilderHistorySections } from "./BuilderHistory";
import { ImpersonateCard } from "./ImpersonateCard";
import { OreForm } from "../../review/pay/OreForm";
import {
  BanForm,
  DeleteAccountForm,
  EditInfoForm,
  LiftBanForm,
  NotifyForm,
  WarnForm,
} from "@/reviewer-dash/app/_components/Moderate";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  DescriptionList,
  Details,
  EmptyState,
  Flash,
  Mono,
  Muted,
  PageHeader,
  Stat,
  StatGrid,
  StatusBadge,
  TextLink,
  formatDate,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

const ROW = "hc-list-row px-4 py-3";

// The builder's projects by where they are now.
const IN_REVIEW = ["shipped", "second_review", "fraud_review", "needs_changes"];
const PROJECT_STAGES: { title: string; holds: (status: string) => boolean }[] = [
  { title: "In review", holds: (status) => IN_REVIEW.includes(status) },
  { title: "Shipped", holds: (status) => status === "approved" },
  { title: "Not shipped", holds: (status) => status !== "approved" && !IN_REVIEW.includes(status) },
];

function fmt(n: number): string {
  return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
}

// The builder page. The route is /players/<id> (Pixl's path). The id is u-<handle> for a sample builder, or the Person id (or handle) of
// a real account, which is what the bans, violations, reports, orders and projects link by (see lib/sample/people-live.ts).
export default async function PlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; page?: string }>;
}) {
  const access = await requirePage("owner");
  // Every builder action (warn, propose a ban, notify, edit, delete) is owner-only.
  const owner = access.isOwner;
  const { id } = await params;
  const { ok, error, page } = await searchParams;
  if (id.startsWith("u-") && !reviewerSamplesOn()) notFound();
  const data = await getPlayer(id);
  if (!data || (!data.live && !reviewerSamplesOn())) notFound();
  const { user, live, projects, violations, bans, actions, proposals } = data;
  const hackatime = live ? await fetchHackatimeReportForPlayer(user.id) : emptyHackatimeReport(true, "account");
  const activeBan = bans.find(banIsActive) ?? null;
  const reports = owner ? await pageReportsAgainst(user.id, page) : null;
  const history = live ? await builderHistory(user.id) : null;
  const openReports = reports?.open ?? 0;
  // A move on a sample builder is saved under the staff member's id; show the name.
  const names = await slackHandles([...proposals.map((p) => p.proposed_by), ...actions.map((a) => a.actor)]);

  // A real builder's figures come from the ledger and per-person credit. A sample builder has neither, so theirs are worked from
  // the sample projects at the one rate in lib/platform/review.ts.
  const sampleMinutes = projects.filter((p) => p.status === "approved").reduce((s, p) => s + (Number(p.approved_hours) || 0), 0) * 60;
  const totals = live ? await builderTotals(user.id) : { ore: creditFor(sampleMinutes).ore, pendingOre: 0, approvedMinutes: sampleMinutes };
  const approvedHours = Math.round(totals.approvedMinutes / 6) / 10;

  return (
    <div className="flex flex-col gap-6 [&>header]:mb-0">
      <div>
        <ButtonLink href="/players" variant="ghost" size="sm" icon="view-back">
          Builders
        </ButtonLink>
      </div>

      <PageHeader
        title={
          <>
            <span className="break-words">{user.display_name}</span>
            {activeBan && (
              <Badge tone="danger" icon="private">
                Banned {activeBan.expires_at ? `until ${formatDate(activeBan.expires_at)}` : "permanently"}
              </Badge>
            )}
            {!activeBan && proposals.length > 0 && (
              <Badge tone="warning" icon="private">
                Ban proposed
              </Badge>
            )}
          </>
        }
        description={
          live ? (
            <>Joined {formatDate(user.created_at)}</>
          ) : (
            <>
              Handle <Mono>{user.id.replace(/^u-/, "")}</Mono>, joined {formatDate(user.created_at)}
            </>
          )
        }
      />

      {/* Action errors arrive as text from the server action. Impersonation subject refusals are already reduced to one generic
          message by startImpersonation; their specific reasons are in the audit log, never in this banner. */}
      <Flash error={error} ok={ok} />

      <StatGrid>
        <Stat
          label="Ore"
          value={fmt(totals.ore)}
          icon="purse-fill"
          hint={`$${((totals.ore * USD_PER_TEN_ORE) / 10).toFixed(2)}${totals.pendingOre ? `, ${totals.pendingOre} pending` : ""}`}
        />
        <Stat label="Approved hours" value={`${fmt(approvedHours)}h`} icon="clock" />
        <Stat label="Projects" value={projects.length} icon="rep" />
        <Stat label="Violations" value={violations.length} icon="important" tone={violations.length > 0 ? "warning" : undefined} />
        {reports && (
          <Stat
            label="Reports"
            value={reports.total}
            icon="flag-fill"
            tone={openReports > 0 ? "danger" : undefined}
            href="/reports"
            hint={openReports > 0 ? `${openReports} open` : undefined}
          />
        )}
      </StatGrid>

      {owner && live && user.id !== access.session.personId && (
        <Details summary="Give or take back Ore">
          <OreForm who={user.id} />
        </Details>
      )}

      {history && <BuilderHistorySections history={history} personId={user.id} mayOpenOrders={can(access, "fulfiller")} />}

      {owner && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Moderate" icon="admin-badge" />
            <div className="flex flex-col divide-y divide-[var(--border)] [&>section]:py-4 [&>section:first-child]:pt-0 [&>section:last-child]:pb-0">
              <section aria-labelledby="mod-warn">
                <h3 id="mod-warn" className="hc-eyebrow mb-3 leading-5">
                  Warn
                </h3>
                <WarnForm userId={user.id} />
              </section>
              <section aria-labelledby="mod-ban">
                <h3 id="mod-ban" className="hc-eyebrow leading-5">
                  Ban
                </h3>
                <p className="hc-caption mb-3 text-xs">A ban is proposed here. A different owner confirms it on Bans.</p>
                <BanForm userId={user.id} isBanned={!!activeBan} isProposed={proposals.length > 0} />
                {activeBan && (
                  <div className="mt-3">
                    <LiftBanForm userId={user.id} name={user.display_name} />
                  </div>
                )}
              </section>
              <section aria-labelledby="mod-notify">
                <h3 id="mod-notify" className="hc-eyebrow mb-3 leading-5">
                  Notify
                </h3>
                <NotifyForm userId={user.id} />
              </section>
            </div>
          </Card>

          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader title="Builder info" icon="person-card" />
              {live ? (
                <>
                  <DescriptionList
                    items={[
                      ["Display name", user.display_name],
                      ["Email", user.email ? <Mono key="email">{user.email}</Mono> : <Muted key="email">None</Muted>],
                    ]}
                  />
                  <p className="hc-caption mt-3 text-sm">These come from the builder&apos;s account. They can&apos;t be edited from this site.</p>
                </>
              ) : (
                <EditInfoForm userId={user.id} displayName={user.display_name} email={user.email ?? ""} />
              )}
            </Card>
            {impersonationEnabled() && <ImpersonateCard playerId={user.id} name={user.display_name} />}
            <Card>
              <CardHeader title="Danger zone" icon="delete" />
              {live ? (
                <p className="hc-caption text-sm">Erasing an account is not available from this site yet.</p>
              ) : (
                <>
                  <p className="hc-caption mb-3 text-sm">
                    For data removal requests: erases the account and everything we hold about them, including journals,
                    projects, orders, notifications and tickets. This can&apos;t be undone.
                  </p>
                  <DeleteAccountForm userId={user.id} />
                </>
              )}
            </Card>
          </div>
        </div>
      )}

      <Card padding="flush">
        <CardHeader title="Hackatime" icon="clock" />
        <HackatimePanel report={hackatime} />
      </Card>

      <Card padding="flush">
        <CardHeader title="Projects" icon="rep" count={projects.length} />
        {projects.length === 0 ? (
          <EmptyState title="No projects yet" icon="rep" />
        ) : (
          PROJECT_STAGES.map(({ title, holds }) => {
            const inStage = projects.filter((p) => holds(p.status));
            if (inStage.length === 0) return null;
            return (
              <section key={title} aria-label={title}>
                <h3 className="hc-eyebrow px-4 pt-3">{title} ({inStage.length})</h3>
                <ul>
                  {inStage.map((p) => (
              <li key={p.id} className={ROW}>
                <div className="flex flex-wrap items-center gap-2">
                  {p.on_desk ? (
                    <TextLink href={`/projects/${p.id}`} className="font-bold">
                      {p.name}
                    </TextLink>
                  ) : (
                    <span className="font-bold">{p.name}</span>
                  )}
                  <StatusBadge status={p.status} />
                  {p.teammate && <Badge outline>Teammate</Badge>}
                  {p.status === "approved" && !p.teammate && p.approved_hours != null && (
                    <Badge>{fmt(Number(p.approved_hours))}h credited</Badge>
                  )}
                </div>
                {p.description && <div className="mt-1 break-words text-sm hc-muted">{p.description}</div>}
                <div className="mt-1 flex flex-wrap gap-3 text-xs hc-muted">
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
                  {p.hackatime_projects.length > 0 && <span>Hackatime: {p.hackatime_projects.join(", ")}</span>}
                  <span>Created {formatDate(p.created_at)}</span>
                </div>
              </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </Card>

      {reports && (
        <Card padding="flush">
          <CardHeader title="Reports" icon="flag-fill" count={reports.total} />
          {reports.total === 0 ? (
            <EmptyState title="No reports filed against this builder" icon="checkmark-all" />
          ) : (
            <ul>
              {reports.rows.map((r) => (
                <li key={r.id} className={ROW}>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <Badge tone={r.status === "open" ? "warning" : "neutral"}>{r.status}</Badge>
                    <span className="min-w-0 flex-1 break-words text-sm">
                      <TextLink href={`/reports/${r.id}`}>{r.reason || "No reason given"}</TextLink>
                    </span>
                    <Muted className="shrink-0 text-xs">
                      by {r.reporter_name}, <Mono>{formatDateTime(r.created_at)}</Mono>
                    </Muted>
                  </div>
                  <div className="mt-1 text-xs hc-muted">
                    {r.rule}. {r.subject}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {reports && <ListPager slot={reports} className="-mt-6" hrefFor={(n) => `/players/${id}?page=${n}`} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card padding="flush">
          <CardHeader title="Violations" icon="important" count={violations.length} />
          {violations.length === 0 ? (
            <EmptyState title="Clean record" icon="checkmark-all" />
          ) : (
            <ul>
              {violations.map((v) => (
                <li key={v.id} className={`${ROW} flex items-baseline gap-3`}>
                  <Badge>{v.kind}</Badge>
                  <span className="min-w-0 flex-1 break-words text-sm">{v.content}</span>
                  <Muted className="shrink-0 text-xs">
                    <Mono>{formatDateTime(v.created_at)}</Mono>
                  </Muted>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card padding="flush">
          <CardHeader title="Bans" icon="private" count={bans.length + proposals.length} />
          {bans.length === 0 && proposals.length === 0 ? (
            <EmptyState title="Never banned" icon="checkmark-all" />
          ) : (
            <ul>
              {proposals.map((p) => (
                <li key={`p-${p.id}`} className={`${ROW} flex flex-wrap items-baseline gap-3 text-sm`}>
                  <Badge tone="warning">Proposed</Badge>
                  <span className="flex-1">
                    {banLength(p.days)}, {p.reason}, by {names.get(p.proposed_by) ?? p.proposed_by}. A different owner confirms it on Bans.
                  </span>
                  <Muted className="text-xs">
                    <Mono>{formatDateTime(p.created_at)}</Mono>
                  </Muted>
                </li>
              ))}
              {bans.map((b) => (
                <li key={b.id} className={`${ROW} flex flex-wrap items-baseline gap-3 text-sm`}>
                  {banIsActive(b) ? (
                    <Badge tone="danger">Active</Badge>
                  ) : (
                    <Badge>{b.lifted_at ? "Lifted" : "Expired"}</Badge>
                  )}
                  <span className="flex-1">
                    {b.reason || "(no reason)"}, by {b.banned_by || "?"}
                  </span>
                  <Muted className="text-xs">
                    <Mono>
                      {formatDateTime(b.created_at)} to {b.expires_at ? formatDateTime(b.expires_at) : "permanent"}
                    </Mono>
                  </Muted>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card padding="flush">
        <CardHeader title="Moderation log" icon="history" count={actions.length} />
        {actions.length === 0 ? (
          <EmptyState title="No moderation actions yet" icon="history" />
        ) : (
          <ul>
            {actions.map((a) => (
              <li key={a.id} className={`${ROW} flex flex-wrap items-baseline gap-3 text-sm`}>
                <Badge tone={LOG_TONE[a.action] ?? "neutral"}>{LOG_LABEL[a.action] ?? a.action}</Badge>
                <span className="flex-1 break-words">{a.detail}</span>
                <Muted className="text-xs">
                  {names.get(a.actor) ?? a.actor}, <Mono>{formatDateTime(a.created_at)}</Mono>
                </Muted>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
