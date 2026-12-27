import "@/reviewer-dash/app/_ui/stacked-table.css";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { listIdeas } from "@/reviewer-dash/lib/db";
import { databaseConfigured } from "@/lib/platform/db";
import { pageStaffIdeas } from "@/lib/platform/ideas-data";
import { ListPager } from "@/reviewer-dash/app/_components/ListPager";
import { pageRows } from "@/reviewer-dash/lib/paging";
import { IdeaBanForm, IdeaUnbanForm } from "@/reviewer-dash/app/_components/Moderate";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import {
  Badge,
  Card,
  EmptyRow,
  FilterBar,
  Flash,
  Muted,
  PageHeader,
  Table,
  TextLink,
  formatDate,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

export default async function IdeasPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; error?: string }>;
}) {
  await requirePage("owner");
  // Real ideas whenever a database is configured; the sample posts only without one, and never in production.
  const real = databaseConfigured();
  if (!real && (process.env.NODE_ENV === "production" || !reviewerSamplesOn())) {
    // The page head stays so Moderation's tabs (drawn under it) still lead to the other queues.
    return (
      <div className="flex flex-col gap-6 [&>header]:mb-0">
        <PageHeader title="Ideas" />
        <NotAvailableYet>No database is connected, so there are no ideas to read.</NotAvailableYet>
      </div>
    );
  }
  const { q, page, error } = await searchParams;
  const found = real ? await pageStaffIdeas(q, page) : null;
  const slot = found ?? pageRows(await listIdeas(q), page);
  const ideas = found
    ? found.rows.map((idea) => ({
        id: idea.id as number | string,
        user_id: idea.authorId,
        title: idea.title,
        body: idea.body,
        created_at: idea.createdAt.toISOString(),
        banned_at: idea.removedAt?.toISOString() ?? null,
        ban_reason: idea.removeReason,
        ban_by: idea.removedByName,
        users: { display_name: idea.authorName, real_name: "" },
      }))
    : (slot.rows as Awaited<ReturnType<typeof listIdeas>>);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Ideas"
        count={slot.total}
        description={real
          ? "Removing an idea hides it from every builder and tells its author the reason. Restoring shows it again."
          : "Practise removing and restoring ideas on sample posts. Changes apply only to this list and send no notifications."}
      />
      {!real && <DataNote kind="sample">Idea posts and moderation changes stay in this server&apos;s sample list.</DataNote>}
      <Flash error={error} />
      <div>
        <FilterBar q={q} placeholder="Search by title" />
        <Card padding="flush">
          <div className="stk">
          <Table headers={["Title", "Author", "Status", "Posted", <span key="actions" className="sr-only">Actions</span>]}>
            {ideas.map((idea) => (
              <tr key={idea.id}>
                <td className="max-w-56 sm:max-w-56 xl:max-w-80">
                  <div className="truncate font-bold">{idea.title}</div>
                  {idea.body && <div className="truncate text-xs"><Muted>{idea.body}</Muted></div>}
                </td>
                <td data-label="Author"><TextLink href={`/players/${idea.user_id}`} className="font-bold">{idea.users?.real_name || idea.users?.display_name || idea.user_id}</TextLink></td>
                <td>
                  {idea.banned_at ? (
                    <div>
                      <Badge tone="danger">removed</Badge>
                      <div className="mt-1 max-w-56 truncate text-xs"><Muted>{idea.ban_by}: {idea.ban_reason}</Muted></div>
                    </div>
                  ) : <Badge tone="success">visible</Badge>}
                </td>
                <td className="text-sm" data-label="Posted"><Muted>{formatDate(idea.created_at)}</Muted></td>
                <td data-end>{idea.banned_at ? <IdeaUnbanForm ideaId={idea.id} /> : <IdeaBanForm ideaId={idea.id} />}</td>
              </tr>
            ))}
            {ideas.length === 0 && <EmptyRow colSpan={5} title={q ? "No ideas match that search" : "No ideas yet"} icon="lightbulb" />}
          </Table>
          </div>
        </Card>
        <ListPager slot={slot} hrefFor={(n) => (q ? `/ideas?q=${encodeURIComponent(q)}&page=${n}` : `/ideas?page=${n}`)} />
      </div>
    </div>
  );
}
