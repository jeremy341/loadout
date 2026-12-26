"use client";

import { useState } from "react";
import {
  banIdea,
  deletePlayerAccount,
  liftBan,
  proposeBan,
  sendNotification,
  unbanIdea,
  updatePlayerInfo,
  warnPlayer,
} from "@/reviewer-dash/app/actions";
import { ActionButton, Button, Field, Input, NativeSelect, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { RULE_KINDS } from "@/lib/platform/rule-kinds";

// Builder and idea moderation forms, shared by the builder (/players), violations, bans,
// reports and ideas pages. A ban is only ever proposed here; a different owner confirms it on Bans.

// The rule and the words are both picked here and both reach the builder, so the message is always shown and editable. A report page
// passes the report's rule and a neutral message that never quotes the reporter.
export function WarnForm({ userId, rule = "Other", message = "" }: { userId: string; rule?: string; message?: string }) {
  return (
    <form action={warnPlayer} className="flex w-full min-w-0 flex-col gap-2">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect name="kind" defaultValue={rule} aria-label="Rule" className="w-auto">
          {RULE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </NativeSelect>
        <ActionButton variant="outline" size="sm" icon="important" pendingLabel="Warning..." confirm="Record a warning? The builder sees it and is told.">
          Warn
        </ActionButton>
      </div>
      <Textarea name="message" rows={2} maxLength={1000} defaultValue={message} placeholder="Message to the builder (blank sends a general reminder)" aria-label="Note to the builder" />
    </form>
  );
}

export function BanForm({
  userId,
  compact = false,
  isBanned = false,
  isProposed = false,
}: {
  userId: string;
  compact?: boolean;
  isBanned?: boolean;
  isProposed?: boolean;
}) {
  const blocked = isBanned || isProposed;
  return (
    <form action={proposeBan} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <Input
        name="reason"
        placeholder="Reason"
        aria-label="Ban reason"
        maxLength={1000}
        className={compact ? "w-32" : "min-w-32 flex-1"}
        required
        disabled={blocked}
      />
      <NativeSelect name="days" defaultValue="7" disabled={blocked} className="w-auto" aria-label="Ban length">
        <option value="1">1 day</option>
        <option value="7">7 days</option>
        <option value="30">30 days</option>
        <option value="0">Permanent</option>
      </NativeSelect>
      <ActionButton variant="danger" size="sm" icon="private" pendingLabel="Proposing..." disabled={blocked}>
        {isBanned ? "Already banned" : isProposed ? "Ban proposed" : "Propose ban"}
      </ActionButton>
    </form>
  );
}

export function NotifyForm({ userId }: { userId: string }) {
  return (
    <form action={sendNotification} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <Input name="title" placeholder="Title" aria-label="Notification title" maxLength={100} className="w-40" required />
      <Input name="body" placeholder="Message" aria-label="Notification message" maxLength={500} className="min-w-40 flex-1" required />
      <ActionButton variant="outline" size="sm" icon="send" pendingLabel="Sending...">
        Notify
      </ActionButton>
    </form>
  );
}

// Folded to one button, so a list of active bans is not a column of empty reason boxes.
export function LiftBanForm({ userId, name, from }: { userId: string; name?: string; from?: "bans" }) {
  const [step, setStep] = useState<"closed" | "open" | "cancelled">("closed");
  if (step !== "open") {
    return (
      <Button type="button" variant="outline" size="sm" aria-expanded={false} autoFocus={step === "cancelled"} onClick={() => setStep("open")}>
        Lift ban
      </Button>
    );
  }
  return (
    <form action={liftBan} className="flex flex-wrap items-center justify-end gap-2">
      <input type="hidden" name="userId" value={userId} />
      {from && <input type="hidden" name="from" value={from} />}
      <Input name="reason" placeholder="Reason (optional)" aria-label="Reason for lifting the ban" maxLength={500} className="w-40" autoFocus />
      <ActionButton
        variant="outline"
        size="sm"
        pendingLabel="Lifting..."
        confirm={`Lift every active ban on ${name ?? "this builder"}? They can sign in again straight away.`}
      >
        Confirm lift
      </ActionButton>
      <Button type="button" variant="ghost" size="sm" onClick={() => setStep("cancelled")}>
        Cancel
      </Button>
    </form>
  );
}

export function IdeaBanForm({ ideaId }: { ideaId: number | string }) {
  return (
    <form action={banIdea} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="ideaId" value={ideaId} />
      <input type="hidden" name="returnTo" value="/ideas" />
      <Input aria-label="Reason" name="reason" placeholder="Reason" maxLength={1000} className="w-40" required />
      <ActionButton variant="danger" size="sm" pendingLabel="Removing..." confirm="Remove this idea from the board?">
        Remove
      </ActionButton>
    </form>
  );
}

export function IdeaUnbanForm({ ideaId }: { ideaId: number | string }) {
  return (
    <form action={unbanIdea}>
      <input type="hidden" name="ideaId" value={ideaId} />
      <ActionButton variant="success" size="sm" pendingLabel="Restoring...">
        Restore
      </ActionButton>
    </form>
  );
}

export function EditInfoForm({
  userId,
  displayName,
  email,
}: {
  userId: string;
  displayName: string;
  email: string;
}) {
  return (
    <form action={updatePlayerInfo} className="flex flex-col gap-4">
      <input type="hidden" name="userId" value={userId} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Display name">
          <Input name="displayName" defaultValue={displayName} maxLength={60} required />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" defaultValue={email} maxLength={200} />
        </Field>
      </div>
      <div>
        <ActionButton size="sm" pendingLabel="Saving...">
          Save info
        </ActionButton>
      </div>
    </form>
  );
}

// Owners only. A full erasure (lib/erasure.ts): the account, everything tied
// to it, and the copies the cascade misses are gone for good once this submits.
export function DeleteAccountForm({ userId }: { userId: string }) {
  return (
    <form action={deletePlayerAccount} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <Input
        aria-label="Reason"
        name="reason"
        placeholder="Reason, e.g. data removal request"
        maxLength={1000}
        className="min-w-48 flex-1"
        required
      />
      <ActionButton
        variant="danger"
        size="sm"
        icon="delete"
        pendingLabel="Erasing..."
        confirm="Erase this builder's account and all their data? This can't be undone. Projects, journals, orders, Ore, notifications and tickets all go."
      >
        Erase all data
      </ActionButton>
    </form>
  );
}
