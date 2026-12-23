// A reviewer note's screenshot. Reviewers only, review host only, and only for a ship whose evidence they may read.
import { noteFolder, readImage } from "@/lib/platform/media-store";
import { loadDeskShip } from "@/lib/platform/review-data";
import { IMAGE_MIME, type ImageType } from "@/lib/platform/uploads";
import { notFoundJson, reviewApi } from "@/reviewer-dash/lib/apiGuard";
import { getProject } from "@/reviewer-dash/lib/db";
import { canReadReviewEvidence } from "@/reviewer-dash/lib/reviewAccess";

export const dynamic = "force-dynamic";

const TYPES: Record<string, ImageType> = { jpg: "jpeg", png: "png", webp: "webp" };

export const GET = reviewApi<{ params: Promise<{ id: string; file: string }> }>("api.projects.note-image", "reviewer", async (access, _request, ctx) => {
  const { id, file } = await ctx.params;
  const seq = Number(id);
  const type = TYPES[file.slice(file.lastIndexOf(".") + 1)];
  if (!Number.isSafeInteger(seq) || seq <= 0 || !type) return notFoundJson();
  const data = await getProject(seq);
  if (!data || !canReadReviewEvidence(access, data.project)) return notFoundJson();
  const ship = await loadDeskShip({ seq });
  const bytes = ship ? await readImage(`${noteFolder(ship.id)}/${file}`) : null;
  if (!bytes) return notFoundJson();
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": IMAGE_MIME[type] } });
});
