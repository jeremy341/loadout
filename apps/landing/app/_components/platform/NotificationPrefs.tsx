"use client";

import { useRef, useState } from "react";
import { setPrefAction } from "@/app/(platform)/dashboard/(shell)/settings/actions";
import type { NotificationKind } from "@/lib/platform/notifications";
import { Callout } from "@/components/ui/Callout";
import { InlineError } from "@/components/ui/InlineError";
import { Switch } from "@/components/ui/Field";
import { SettingRow, SettingRows } from "./SettingRow";
import "./notifications.css";
import "./records.css";

const LABELS: Record<NotificationKind, string> = {
  kudos: "Someone gives kudos to your project",
  follow: "Someone follows you",
  "collab-invite": "You are invited to a project",
  "collab-accepted": "Someone accepts your invite to a project",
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

// The Slack messages a builder gets, one switch per kind. A change saves at once and the status line says "Saved."; if the save
// fails the switch goes back and an error under the list says why. With no Slack account linked (`linked` false) nothing can
// arrive, and the page says so.
export function NotificationPrefs({ initial, kinds, linked }: Readonly<{ initial: Record<NotificationKind, boolean>; kinds: readonly NotificationKind[]; linked: boolean }>) {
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
    <section aria-labelledby="notifications-heading">
      <h2 id="notifications-heading" className="pf-sr">Notifications</h2>
      <SettingRows>
        <SettingRow title="Slack messages" hint="Hannes sends these to you on Slack. Warnings, bans and changes to staff access are always sent.">
          {linked ? null : (
            <Callout tone="warning" title="No Slack account linked">
              Nothing can reach you until you <a href="/api/auth/hackclub/start">sign in again with Hack Club Auth</a> with your Slack linked.
            </Callout>
          )}
          <p className="pf-nt-note" id="pf-nt-prefs-note">Each change saves as soon as you switch it.</p>
          <ul className="pf-nt-prefs pf-rec-list" aria-describedby="pf-nt-prefs-note">
            {kinds.map((kind) => (
              <li key={kind}>
                <Switch label={LABELS[kind]} checked={prefs[kind]} onChange={(event) => void change(kind, event.currentTarget.checked)} />
              </li>
            ))}
          </ul>
          <p className="pf-nt-status" role="status">{saved && !error ? "Saved." : ""}</p>
          <InlineError>{error}</InlineError>
        </SettingRow>
      </SettingRows>
    </section>
  );
}
