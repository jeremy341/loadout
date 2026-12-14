"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { FailedCheckLine, hackatimeNoticeTone } from "./CodingHoursRow";
import { refreshHackatimeAction, unlinkHackatimeAction } from "./hackatime-actions";
import type { HackatimePanelData } from "@/lib/platform/hackatime/oauth-data";

function connectionMessage(code: string | null): string {
  if (code === "rate-limited") return "You refreshed Hackatime recently. Try again in about 10 minutes.";
  if (code === "not-configured") return "Hackatime linking is not configured in this staging environment.";
  if (code === "not-authenticated") return "Your session ended. Sign in again before changing this link.";
  if (code === "read-only") return "This is a read-only view of the builder's account. The Hackatime link was not changed.";
  return "LOADOUT could not refresh Hackatime right now. Try again later.";
}

function startErrorMessage(code: string | null): string {
  if (code === "rate_limited") return "Too many connection attempts. Wait a minute and try again.";
  if (code === "not_configured") return "Hackatime linking is not configured in this staging environment.";
  if (code === "consent_required") return "Review the data use details and accept before connecting.";
  if (code === "read_only") return "This is a read-only view of the builder's account. The Hackatime link was not changed.";
  return "LOADOUT could not start the Hackatime connection. Try again later.";
}

function providerUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return url.protocol === "https:" || localHttp ? url.toString() : null;
  } catch {
    return null;
  }
}

async function responseError(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "error" in body && typeof body.error === "string") return body.error;
  } catch {
    return null;
  }
  return null;
}

function ConsentDisclosure() {
  return (
    <div className="pf-wiz-hk-consent-copy">
      <p>LOADOUT reads your Hackatime project names and daily time spans from the most recent 120 days. The hours shown here are summed from those spans; totals in Hackatime&apos;s project-list response are not stored. Previously synced time outside that window stays until you unlink.</p>
      <p>Reviewers can see the linked projects and tracked time while checking your work. LOADOUT uses this data to match tracked work to a project and help reviewers check your project.</p>
      <p>You can unlink here at any time. Unlink removes the LOADOUT copy and stops scheduled sync.</p>
    </div>
  );
}

function ConsentPanel({
  accepted,
  busy,
  buttonLabel,
  onChange,
  onConnect,
}: Readonly<{
  accepted: boolean;
  busy: boolean;
  buttonLabel: string;
  onChange: (value: boolean) => void;
  onConnect: () => void;
}>) {
  return (
    <div className="pf-wiz-hk-connect">
      <ConsentDisclosure />
      <label className="pf-wiz-hk-consent">
        <input type="checkbox" checked={accepted} onChange={(event) => onChange(event.target.checked)} />
        <span>I agree to let LOADOUT read this Hackatime data for project review.</span>
      </label>
      <Button type="button" variant="secondary" disabled={!accepted} loading={busy} loadingLabel="Connecting" onClick={onConnect}>
        {buttonLabel}
      </Button>
    </div>
  );
}

function StoredDataUnlink({
  updating,
  confirming,
  onToggle,
  onUnlink,
}: Readonly<{ updating: boolean; confirming: boolean; onToggle: () => void; onUnlink: () => void }>) {
  return (
    <div className="pf-wiz-hk-actions">
      {!confirming ? (
        <Button type="button" variant="danger" disabled={updating} onClick={onToggle}>Remove stored Hackatime data</Button>
      ) : (
        <div className="pf-wiz-hk-confirm">
          <p>This removes the stored Hackatime projects, tokens and time from LOADOUT.</p>
          <Button type="button" variant="danger" loading={updating} loadingLabel="Removing" onClick={onUnlink}>Confirm removal</Button>
          <Button type="button" variant="text" disabled={updating} onClick={onToggle}>Keep data</Button>
        </div>
      )}
    </div>
  );
}

function UnavailablePanel({
  state,
  hasStoredLink,
  updating,
  confirming,
  onConfirm,
  onUnlink,
}: Readonly<{
  state: "disabled" | "not-configured";
  hasStoredLink: boolean;
  updating: boolean;
  confirming: boolean;
  onConfirm: () => void;
  onUnlink: () => void;
}>) {
  const copy = state === "disabled"
    ? "Hackatime is not connected in this staging environment. Project names and time are not being read."
    : "Hackatime linking is not configured. Project names and time are not being read.";
  return (
    <>
      <p className="pf-hint">{copy}</p>
      {hasStoredLink && <StoredDataUnlink updating={updating} confirming={confirming} onToggle={onConfirm} onUnlink={onUnlink} />}
    </>
  );
}

function ProjectList({
  projects,
  picked,
  onPick,
}: Readonly<{
  projects: Extract<HackatimePanelData, { state: "linked" }>["projects"];
  picked: readonly string[];
  onPick: (name: string, checked: boolean) => void;
}>) {
  return (
    <ul className="pf-wiz-hk-list" aria-label="Your Hackatime projects">
      {projects.map((project) => (
        <li key={project.name}>
          <label className="pf-wiz-hk-row">
            <input
              type="checkbox"
              checked={picked.includes(project.name)}
              aria-label={`Map ${project.name} to this project`}
              onChange={(event) => onPick(project.name, event.target.checked)}
            />
            <span className="pf-wiz-hk-name">{project.name}</span>
            <span className="pf-wiz-hk-hours">{project.hours} h</span>
            {project.mappedProjectTitle && (
              <span className="pf-wiz-hk-mapping">Mapped to {project.mappedProjectTitle}. Selecting it will replace that mapping.</span>
            )}
            {picked.includes(project.name) && <input type="hidden" name="hackatimeProjectName" value={project.name} />}
          </label>
        </li>
      ))}
    </ul>
  );
}

function LinkActions({
  updating,
  confirmUnlink,
  onRefresh,
  onToggleRelink,
  onConfirmUnlink,
  onUnlink,
}: Readonly<{
  updating: boolean;
  confirmUnlink: boolean;
  onRefresh: () => void;
  onToggleRelink: () => void;
  onConfirmUnlink: () => void;
  onUnlink: () => void;
}>) {
  return (
    <div className="pf-wiz-hk-actions">
      <Button type="button" variant="secondary" loading={updating} loadingLabel="Refreshing" onClick={onRefresh}>Refresh projects</Button>
      <Button type="button" variant="text" disabled={updating} onClick={onToggleRelink}>Connect a different account</Button>
      {!confirmUnlink ? (
        <Button type="button" variant="danger" disabled={updating} onClick={onConfirmUnlink}>Unlink Hackatime</Button>
      ) : (
        <div className="pf-wiz-hk-confirm">
          <p>Unlinking deletes the stored Hackatime projects and time from LOADOUT.</p>
          <Button type="button" variant="danger" loading={updating} loadingLabel="Unlinking" onClick={onUnlink}>Confirm unlink</Button>
          <Button type="button" variant="text" disabled={updating} onClick={onConfirmUnlink}>Keep linked</Button>
        </div>
      )}
    </div>
  );
}

function LinkedPanel({
  data,
  picked,
  relinking,
  consented,
  connecting,
  updating,
  confirmUnlink,
  onPick,
  onConsent,
  onConnect,
  onRefresh,
  onToggleRelink,
  onConfirmUnlink,
  onUnlink,
}: Readonly<{
  data: Extract<HackatimePanelData, { state: "linked" }>;
  picked: readonly string[];
  relinking: boolean;
  consented: boolean;
  connecting: boolean;
  updating: boolean;
  confirmUnlink: boolean;
  onPick: (name: string, checked: boolean) => void;
  onConsent: (value: boolean) => void;
  onConnect: () => void;
  onRefresh: () => void;
  onToggleRelink: () => void;
  onConfirmUnlink: () => void;
  onUnlink: () => void;
}>) {
  return (
    <>
      {/* A failed last check never shows an old number or a project: the row says so and offers Try again. */}
      {data.lastError ? <FailedCheckLine busy={updating} onTryAgain={onRefresh} /> : (
        <>
          <p className="pf-hint">Choose the Hackatime projects that belong to this LOADOUT project.</p>
          {data.projects.length === 0
            ? <p className="pf-hint">No Hackatime projects were returned yet. Track a session, then refresh.</p>
            : <ProjectList projects={data.projects} picked={picked} onPick={onPick} />}
          {picked.length > 0 && <p className="pf-hint">Selected projects map to this LOADOUT project when you create it.</p>}
        </>
      )}
      <LinkActions
        updating={updating}
        confirmUnlink={confirmUnlink}
        onRefresh={onRefresh}
        onToggleRelink={onToggleRelink}
        onConfirmUnlink={onConfirmUnlink}
        onUnlink={onUnlink}
      />
      {relinking && (
        <ConsentPanel
          accepted={consented}
          busy={connecting}
          buttonLabel="Connect a different account"
          onChange={onConsent}
          onConnect={onConnect}
        />
      )}
    </>
  );
}

export function HackatimeProjects({
  data,
  notice = null,
}: Readonly<{ data: HackatimePanelData; notice?: string | null }>) {
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [consented, setConsented] = useState(false);
  const [relinking, setRelinking] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [message, setMessage] = useState("");
  let panel: ReactNode;

  async function connect() {
    if (!consented) return;
    setConnecting(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/hackatime/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consented: true }),
        cache: "no-store",
      });
      if (!response.ok) {
        setMessage(startErrorMessage(await responseError(response)));
        return;
      }
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || !("authorizeUrl" in body) || typeof body.authorizeUrl !== "string") {
        setMessage("LOADOUT could not start the Hackatime connection. Try again later.");
        return;
      }
      const destination = providerUrl(body.authorizeUrl);
      if (!destination) {
        setMessage("Hackatime has an invalid connection address. Contact the LOADOUT owner.");
        return;
      }
      window.location.assign(destination);
    } catch {
      setMessage("LOADOUT could not start the Hackatime connection. Try again later.");
    } finally {
      setConnecting(false);
    }
  }

  async function refresh() {
    setUpdating(true);
    setMessage("");
    try {
      const result = await refreshHackatimeAction();
      if (!result.ok) {
        setMessage(connectionMessage(result.code));
        setUpdating(false);
        return;
      }
      window.location.reload();
    } catch {
      setMessage(connectionMessage("provider-error"));
      setUpdating(false);
    }
  }

  async function unlink() {
    setUpdating(true);
    setMessage("");
    try {
      const result = await unlinkHackatimeAction();
      if (!result.ok) {
        setMessage(connectionMessage(result.code));
        setUpdating(false);
        return;
      }
      window.location.reload();
    } catch {
      setMessage("LOADOUT could not unlink Hackatime right now. Try again later.");
      setUpdating(false);
    }
  }

  function choose(name: string, checked: boolean) {
    setPicked((current) => checked ? [...new Set([...current, name])] : current.filter((entry) => entry !== name));
  }

  switch (data.state) {
    case "disabled":
    case "not-configured":
      panel = (
        <UnavailablePanel
          state={data.state}
          hasStoredLink={data.hasStoredLink}
          updating={updating}
          confirming={confirmUnlink}
          onConfirm={() => setConfirmUnlink((value) => !value)}
          onUnlink={unlink}
        />
      );
      break;
    case "ready":
      panel = <ConsentPanel accepted={consented} busy={connecting} buttonLabel="Connect Hackatime" onChange={setConsented} onConnect={connect} />;
      break;
    case "linked":
      panel = (
        <LinkedPanel
          data={data}
          picked={picked}
          relinking={relinking}
          consented={consented}
          connecting={connecting}
          updating={updating}
          confirmUnlink={confirmUnlink}
          onPick={choose}
          onConsent={setConsented}
          onConnect={connect}
          onRefresh={refresh}
          onToggleRelink={() => { setRelinking((value) => !value); setConsented(false); setMessage(""); }}
          onConfirmUnlink={() => setConfirmUnlink((value) => !value)}
          onUnlink={unlink}
        />
      );
  }

  return (
    <section className="pf-wiz-hk" aria-labelledby="wiz-hk-heading">
      <h2 id="wiz-hk-heading">Hackatime projects</h2>
      {notice && <Callout tone={hackatimeNoticeTone(notice)}>{notice}</Callout>}
      {panel}
      {message && <Callout tone="error" live>{message}</Callout>}
    </section>
  );
}
