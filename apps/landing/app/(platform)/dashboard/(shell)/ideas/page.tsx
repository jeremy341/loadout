import type { Metadata } from "next";
import { IdeaBoard } from "@/app/_components/platform/IdeaBoard";
import { db } from "@/lib/platform/db";
import { IDEA_STATUSES, normalizeIdeaQuery, parseIdeaSort, type IdeaStatus } from "@/lib/platform/ideas";
import { listIdeas } from "@/lib/platform/ideas-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Ideas - LOADOUT" };

export default async function IdeasPage({ searchParams }: Readonly<{ searchParams: Promise<Record<string, string | string[] | undefined>> }>) {
  const viewer = await requireViewer();
  const params = await searchParams;
  const rawStatus = params.status;
  const status: IdeaStatus = typeof rawStatus === "string" && IDEA_STATUSES.includes(rawStatus as IdeaStatus) ? (rawStatus as IdeaStatus) : "open";
  // Newest first unless the address names another known order.
  const sort = params.sort === parseIdeaSort(params.sort) ? parseIdeaSort(params.sort) : "new";
  const query = normalizeIdeaQuery(params.q);
  const [ideas, openCount] = await Promise.all([
    listIdeas(viewer.id, { status, sort, query }),
    db().idea.count({ where: { authorId: viewer.id, status: "open", removedAt: null } }),
  ]);

  return <IdeaBoard ideas={ideas} viewerId={viewer.id} openCount={openCount} status={status} sort={sort} query={query} />;
}
