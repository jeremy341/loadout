import type { ReactNode } from "react";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { StatusBadge } from "@/reviewer-dash/app/_components/ProjectBadges";
import { Callout, EmptyState, TextLink, formatDateTime } from "@/reviewer-dash/app/_ui/ui";

/** Why the review tab has no verdict form. A ban, then the viewer's own standing, then a hold, then the ship's stage. */
export function ReviewClosed({
  projectId,
  status,
  shelved = null,
  banned,
  held,
  isOwn,
  isReviewer,
  isFinalStage,
  ownProposal = false,
  ownPass = false,
  noScoreComing = false,
  continueForm,
}: {
  projectId: number;
  status: string;
  shelved?: "archived" | "rejected" | null;
  banned: { by: string | null; at: string; reason: string | null } | null;
  held: { by: string | null } | null;
  isOwn: boolean;
  isReviewer: boolean;
  isFinalStage: boolean;
  ownProposal?: boolean;
  ownPass?: boolean;
  /** Telescreen is off and ships may move on without a score (fraud/config.ts). */
  noScoreComing?: boolean;
  /** The button that moves a parked ship on, for someone who may. */
  continueForm?: ReactNode;
}) {
  if (banned)
    return (
      <Callout tone="danger" icon="important">
        <strong>This project was banned{banned.by ? ` by ${banned.by}` : ""} on {formatDateTime(banned.at)}.</strong>{" "}
        It can't be reviewed anymore and can never be shipped again.
        {banned.reason && <span className="mt-1 block whitespace-pre-wrap break-words">Reason: {banned.reason}</span>}
      </Callout>
    );
  if (shelved)
    return (
      <Callout tone="neutral" icon="private">
        This project is {shelved}. No verdict can be given. An owner can restore it on the{" "}
        <TextLink href={`/projects/${projectId}`} className="font-bold">
          project page
        </TextLink>
        .
      </Callout>
    );
  if (isOwn)
    return (
      <EmptyState title="Your own submission" icon="private">
        {isFinalStage ? "Another owner has to give the final verdict." : "Someone else has to review it."}
      </EmptyState>
    );
  if (!isReviewer)
    return (
      <EmptyState title="You are not reviewing" icon="private">
        Your account is set to not review, so this page is read-only for you.
      </EmptyState>
    );
  if (held)
    return (
      <Callout tone="warning" icon="private">
        On hold by {staffName(held.by, "an owner")}. No verdict can be given until the hold is released.
      </Callout>
    );
  if (ownProposal)
    return (
      <Callout tone="neutral" icon="clock">
        You proposed this ban. Another final reviewer or an owner has to confirm or overturn it.
      </Callout>
    );
  if (status === "fraud_review" && noScoreComing)
    return (
      <Callout tone="warning" icon="important">
        Passed the first review. Telescreen is not set up, so no fraud score will come. An owner or a final reviewer can move it to
        Spot check without one; the Ore stays pending until the final verdict.
        {continueForm}
      </Callout>
    );
  if (ownPass)
    return (
      <Callout tone="neutral" icon="clock">
        You passed this in the first pass. Another final reviewer or an owner gives the final verdict.
      </Callout>
    );
  if (status === "fraud_review")
    return (
      <Callout tone="neutral" icon="clock">
        Passed the first review. Parked until Telescreen returns its fraud score; the Ore stays pending.
        An owner can move it on from Actions.
      </Callout>
    );
  if (isFinalStage)
    return (
      <Callout tone="neutral" icon="clock">
        Passed the first review. Waiting on a final reviewer to sign off before Ore is credited.
      </Callout>
    );
  return (
    <Callout tone="neutral" icon="checkmark">
      <span className="inline-flex flex-wrap items-center gap-2">
        Already reviewed <StatusBadge status={status} />
      </span>
      <p className="mt-1">
        See the{" "}
        <TextLink href={`/projects/${projectId}`} className="font-bold">
          project page
        </TextLink>{" "}
        to revert or take further action.
      </p>
    </Callout>
  );
}
