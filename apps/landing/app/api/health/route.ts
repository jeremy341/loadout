import { livenessResponse } from "@/lib/platform/readiness";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return livenessResponse();
}
