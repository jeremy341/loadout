"use client";

import { useActionState, useState } from "react";
import { setFlagState, type FormState } from "@/lib/platform/actions";
import { REASON_MAX, REASON_MIN } from "@/lib/platform/audit";
import { Badge, buttonClass, Details, Input, Mono } from "@/reviewer-dash/app/_ui/ui";
import type { FlagRow } from "./flag-rows";

// The Flags fold of the settings page: every feature flag with its state, and a switch for owners. The write is the existing
// setFlagState server action (lib/platform/actions.ts): owner-only on the server whatever this page shows, a written reason of
// REASON_MIN+ characters, the change and its AuditEvent ("flag.set", with before and after) in one transaction, and then the
// flag cache forgotten (forgetFlag) so the next read in this process sees the new value. This component only collects the reason
// and shows the result. Stasis has no flag UI to port (its settings are edited in the database); the shape is LOADOUT's.
function FlagItem({ flag }: { flag: FlagRow }) {
  const [enabled, setEnabled] = useState(flag.enabled);
  // Held here so a refused reason stays in the box: a form action clears uncontrolled fields.
  const [reason, setReason] = useState("");
  const [state, formAction, pending] = useActionState(
    async (previous: FormState, formData: FormData): Promise<FormState> => {
      const result = await setFlagState(previous, formData);
      if (result.status === "saved") {
        setEnabled(formData.get("target") === "on");
        setReason("");
      }
      return result;
    },
    { status: "idle" } as FormState,
  );

  return (
    <li className="st-flag">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold">
            <Mono>{flag.name}</Mono>
          </h3>
          <p className="hc-caption text-xs">
            {flag.description} · {flag.updatedAt ? `Last changed ${new Date(flag.updatedAt).toLocaleString()}` : "Never changed (off by default)"}
          </p>
        </div>
        <Badge tone={enabled ? "success" : "neutral"}>{enabled ? "On" : "Off"}</Badge>
      </div>
      {flag.known ? (
        <form action={formAction} className="mt-2 flex flex-wrap items-center gap-2">
          <input type="hidden" name="name" value={flag.name} />
          <input type="hidden" name="target" value={enabled ? "off" : "on"} />
          <Input
            name="reason"
            className="w-72 max-w-full"
            aria-label={`Reason for changing ${flag.name}`}
            placeholder={`Reason, ${REASON_MIN}+ characters`}
            required
            minLength={REASON_MIN}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button type="submit" className={buttonClass(enabled ? "outline" : "primary", "sm")} disabled={pending} aria-busy={pending}>
            {pending ? "Saving..." : enabled ? "Turn off" : "Turn on"}
          </button>
        </form>
      ) : (
        <p className="hc-caption mt-2 text-xs">This flag is no longer in the code, so it can&apos;t be changed here.</p>
      )}
      {state.status === "error" && (
        <p className="hc-problem mt-2 text-sm" role="alert">
          {state.message}
        </p>
      )}
      {state.status === "saved" && (
        <p className="hc-caption mt-2 text-sm" role="status">
          {state.message}
        </p>
      )}
    </li>
  );
}

export default function FlagsSection({ flags, open = false }: { flags: FlagRow[]; open?: boolean }) {
  return (
    <Details open={open} summary="Feature flags">
      <p className="hc-caption mb-1 text-xs">Owners only. Every change is audited and reaches all servers within 30 seconds.</p>
      <ul>
        {flags.map((flag) => (
          <FlagItem key={flag.name} flag={flag} />
        ))}
      </ul>
    </Details>
  );
}
