"use client";

import { useRef, useState } from "react";
import { setPrefAction } from "@/app/(platform)/dashboard/(shell)/notifications/actions";
import { isMandatory, NOTIFICATION_KINDS, type NotificationKind } from "@/lib/platform/notifications";
import { InlineError } from "@/components/ui/InlineError";
import { Switch } from "@/components/ui/Field";
import "./notifications.css";
import "./records.css";

const LABELS: Record<NotificationKind, string> = {
  kudos: "Someone gives kudos to your project",
  follow: "Someone follows you",
  "collab-invite": "You are invited to a project",
  "collab-accepted": "Someone accepts your invite to a project",
  "idea-application": "Someone offers to build your idea",
  "ship-approved": "A ship of yours is approved",
  "ship-needs-changes": "A ship of yours needs changes",
  "order-update": "An order of yours changes",
  "referral-qualified": "A referral of yours counts",
  "review-reshipped": "For reviewers: a ship you asked to hear about is sent again",
  "review-assignment": "For reviewers: a ship reserved for you is waiting or goes back to the queue",
  "staff-pay": "For staff: Ore you earn for reviews and shipping orders",
  "project-update": "A project of yours moves in review or has its hours corrected",
  "team-decision": "The team decides a form you sent or a report you made",
  "team-message": "The team sends you a message",
  moderation: "Warnings and bans (always on)",
  "team-access": "Your staff access changes (always on)",
};

// One switch per kind. A change saves at once and the status line says "Saved."; if the save fails the switch goes back and an error
// under the list says why.
export function NotificationPrefs({ initial }: Readonly<{ initial: Record<NotificationKind, boolean> }>) {
  const [prefs, setPrefs] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const inflight = useRef(new Set<string>());

  async function change(kind: NotificationKind, enabled: boolean) {
    if (inflight.current.has(kind)) return;
    inflight.current.add(kind);
    setPrefs((current) => ({ ...current, [kind]: enabled }));
    try {
      const result = await setPrefAction(kind, enabled);
      if (!result.ok) throw new Error(result.message);
      setError("");
      setSaved(true);
    } catch (e) {
      setPrefs((current) => ({ ...current, [kind]: !enabled }));
      setSaved(false);
      setError(e instanceof Error && e.message.length < 120 ? e.message : "Could not save. Try again.");
    } finally {
      inflight.current.delete(kind);
    }
  }

  return (
    <section className="pf-nt-sec pf-plate" aria-labelledby="pf-nt-prefs">
      <h2 id="pf-nt-prefs" className="pf-nt-h pf-z-heading">Tell me when</h2>
      <p className="pf-nt-note" id="pf-nt-prefs-note">Each change saves as soon as you switch it.</p>
      <ul className="pf-nt-prefs pf-rec-list" aria-describedby="pf-nt-prefs-note">
        {NOTIFICATION_KINDS.filter((kind) => !isMandatory(kind)).map((kind) => (
          <li key={kind}>
            <Switch label={LABELS[kind]} checked={prefs[kind]} onChange={(event) => void change(kind, event.currentTarget.checked)} />
          </li>
        ))}
      </ul>
      <p className="pf-nt-status" role="status">{saved && !error ? "Saved." : ""}</p>
      <InlineError>{error}</InlineError>
    </section>
  );
}
