"use server";
// Team controls the Pixl port lacks a button for (R roles): the full-queue marker. setTeamPerms reads and writes DB grants with
// their audit row in one transaction; its local projection is only used for sample mode.
import { redirect } from "next/navigation";
import { requirePage } from "../lib/guard";
import { FULL_QUEUE } from "../lib/roles";
import { peopleStore } from "../lib/sample/people-data";
import { setTeamPerms } from "../lib/teamPerms";

export async function setFullQueue(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  const enable = formData.get("enable") === "1";
  const existing = peopleStore.admins.get(slackId);
  if (!slackId) return;
  await setTeamPerms(access, {
    slackId,
    name: existing?.name ?? slackId,
    update: (before) => enable
      ? [...before.filter((permission) => permission !== FULL_QUEUE), FULL_QUEUE]
      : before.filter((permission) => permission !== FULL_QUEUE),
    label: enable ? "full queue access granted" : "full queue access removed",
  });
  redirect(`/reviewers/${slackId}`);
}
