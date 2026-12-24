import { NextResponse } from "next/server";
import { shareReadAllowed, sharedPhotoFile } from "@/lib/platform/journal-share-data";
import { readImage } from "@/lib/platform/media-store";
import { IMAGE_MIME, type ImageType } from "@/lib/platform/uploads";

// GET /api/journals/[projectId]/[token]/media/[mediaId]   one photo of a shared journal, with no session: the link's token is checked
// as the page checks it (lib/platform/journal-share-data.ts). Every refusal, the rate limit too, is the same 404. Nothing is cached,
// so revoking the link stops the photos at once. /api/journal-media keeps its own signed-in rules and is not changed by this.
const EXT_TYPE: Record<string, ImageType> = { jpg: "jpeg", png: "png", webp: "webp" };
const notFound = () => new NextResponse("Not found", { status: 404 });

export async function GET(request: Request, { params }: { params: Promise<{ projectId: string; token: string; mediaId: string }> }) {
  const { projectId, token, mediaId } = await params;
  if (!(await shareReadAllowed("photo", request.headers))) return notFound();
  const path = await sharedPhotoFile(projectId, token, mediaId);
  if (!path) return notFound();
  const bytes = await readImage(path);
  const type = EXT_TYPE[path.split(".").pop() ?? ""];
  if (!bytes || !type) return notFound();
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": IMAGE_MIME[type],
      "Content-Length": String(bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Disposition": "inline",
    },
  });
}
