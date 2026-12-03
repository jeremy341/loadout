import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IdeaPageView } from "@/app/_components/platform/IdeaPageView";
import { getIdea, listApplications } from "@/lib/platform/ideas-view-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Idea - LOADOUT" };

// One idea: the full text, the votes, and (for its author only) the applications with Accept and Decline. A missing idea, a banned
// author and a block are all the same plain 404.
export default async function IdeaPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const viewer = await requireViewer();
  const { id } = await params;
  const idea = await getIdea(viewer.id, id);
  if (!idea) notFound();
  const own = idea.authorId === viewer.id;
  const applications = own ? await listApplications(viewer.id, idea.id) : [];

  return <IdeaPageView idea={idea} own={own} applications={applications} />;
}
