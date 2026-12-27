"use server";

// "Sync now" on the Airbridge page: the hourly job, run by hand. The job lock keeps two from running at once, and the run is recorded.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runJob } from "@/lib/platform/jobs/runner";
import { requirePage } from "@/reviewer-dash/lib/guard";

export async function syncNow(): Promise<void> {
  await requirePage("fulfiller");
  const result = await runJob("airbridge-sync", "manual");
  revalidatePath("/reviewer/fulfillment/airbridge-preview");
  redirect(result.code === "ok" ? "/fulfillment/airbridge-preview" : "/fulfillment/airbridge-preview?sync=failed");
}
