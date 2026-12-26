import { db } from "@/lib/platform/db";
import { readImage } from "@/lib/platform/media-store";
import { IMAGE_MIME, type ImageType } from "@/lib/platform/uploads";
import { notFoundJson, reviewApi } from "@/reviewer-dash/lib/apiGuard";
import { getProject } from "@/reviewer-dash/lib/db";
import { onShipEntry } from "@/reviewer-dash/lib/journalPhotos";
import { canReadReviewEvidence } from "@/reviewer-dash/lib/reviewAccess";

const EXT_TYPE: Record<string, ImageType> = { jpg: "jpeg", png: "png", webp: "webp" };

// A journal photo for the review desk, behind the same gate as the ship's other evidence. Never cached: access can be withdrawn.
export const GET = reviewApi<{ params: Promise<{ id: string; photo: string }> }>("api.projects.journalPhoto", "reviewer", async (access, _request, { params }) => {
  const { id, photo } = await params;
  const data = await getProject(Number(id));
  if (!data || !canReadReviewEvidence(access, data.project)) return notFoundJson();
  const row = await db().journalMedia.findFirst({ where: { ...onShipEntry(data.project.id), id: photo }, select: { path: true } });
  const type = row && EXT_TYPE[row.path.split(".").pop() ?? ""];
  const bytes = row && type ? await readImage(row.path) : null;
  if (!type || !bytes) return notFoundJson();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": IMAGE_MIME[type],
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Disposition": "inline",
    },
  });
});
