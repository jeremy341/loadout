// The warning on an open order whose buyer is banned, and the owner's per-order allowance (lib/platform/banned-buyer.ts).
import { Callout, Checkbox, Field, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { allowDeskBannedSend } from "./actions";
import { DeskForm } from "./DeskForm";

export function BannedBuyer({ ban, kind, order, canAllow }: { ban: { banned: boolean; allowed: boolean } | null; kind: "shop" | "custom"; order: string; canAllow: boolean }) {
  if (!ban?.banned) return null;
  if (ban.allowed) {
    return (
      <Callout tone="warning">
        <strong>This account is banned.</strong> An owner has allowed this order to be bought and sent.
      </Callout>
    );
  }
  return (
    <>
      <Callout tone="danger" icon="important">
        <strong>This account is banned.</strong> Do not buy or send anything. An owner can cancel the order to refund it, or allow it here.
      </Callout>
      {canAllow ? (
        <DeskForm action={allowDeskBannedSend} submit="Allow sending anyway" pending="Allowing…" variant="outline">
          <input type="hidden" name="order" value={order} />
          <input type="hidden" name="kind" value={kind} />
          <Field label="Why"><Textarea name="reason" required minLength={10} maxLength={500} rows={2} /></Field>
          <Checkbox name="confirm" value="yes" required label="Yes, send to this banned account" />
        </DeskForm>
      ) : null}
    </>
  );
}
