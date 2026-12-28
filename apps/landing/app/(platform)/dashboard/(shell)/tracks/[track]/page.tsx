import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TrackView } from "@/app/_components/platform/TrackView";
import { trackProgressForPerson } from "@/lib/platform/progress-data";
import { requireViewer } from "@/lib/platform/session";
import { trackBySlug } from "@/lib/platform/tracks";

export const metadata: Metadata = { title: "Track - LOADOUT" };

export default async function TrackPage({ params }: { params: Promise<{ track: string }> }) {
  const viewer = await requireViewer();
  const { track: slug } = await params;
  const track = trackBySlug(slug);
  if (!track) notFound();

  const progress = await trackProgressForPerson(viewer.id);
  const hours = progress.find((row) => row.track === track) ?? { approved: 0, pending: 0, xp: 0 };
  return <TrackView track={track} hours={hours} xp={hours.xp} />;
}
