"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { InlineError } from "@/components/ui/InlineError";
import type { FormState } from "@/lib/platform/actions";
import { equipExpedition } from "@/lib/platform/expedition-actions";
import "../expeditions.css";
import "../expedition-missions.css";

const idle: FormState = { status: "idle" };

export type EquipProject = { id: string; title: string; reason: string };

function EquipForm({ expeditionId, projects, onDone, onCancel }: Readonly<{ expeditionId: string; projects: readonly EquipProject[]; onDone: () => void; onCancel: () => void }>) {
  const [state, action, pending] = useActionState(equipExpedition, idle);
  const first = projects.find((project) => !project.reason)?.id ?? "";
  const [chosen, setChosen] = useState(first);
  const errorId = useId();

  useEffect(() => {
    if (state.status === "saved") onDone();
    // onDone is read once, when the action finishes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form action={action} className="ex-equip-form" noValidate>
      <input type="hidden" name="expeditionId" value={expeditionId} />
      <div className="ex-choice-sheet pf-paper">
        <fieldset className="ex-choose" aria-describedby={state.status === "error" ? errorId : undefined}>
          <legend className="ex-label pf-z-heading">Your projects in this track</legend>
          {projects.map((project) => (
            <label className="ex-choice" key={project.id} data-off={project.reason ? "true" : undefined}>
              <input type="radio" name="projectId" value={project.id} checked={chosen === project.id} disabled={Boolean(project.reason)} onChange={() => setChosen(project.id)} />
              <span className="ex-choice-title">{project.title}</span>
              {project.reason ? <span className="ex-choice-why">{project.reason}</span> : null}
            </label>
          ))}
        </fieldset>
      </div>
      <InlineError id={errorId}>{state.status === "error" ? state.message : null}</InlineError>
      <ActionBar>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={pending} loadingLabel="Equipping" disabled={!chosen}>
          Equip
        </Button>
      </ActionBar>
    </form>
  );
}

// The one Equip button on an expedition page. It opens a sheet (a panel on the right, a bottom sheet on a phone) with a plain choice of
// the builder's own projects in the expedition's track; a project that cannot take it says why and cannot be chosen.
export function EquipExpedition({ expeditionId, name, projects }: Readonly<{ expeditionId: string; name: string; projects: readonly EquipProject[] }>) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const anyOk = projects.some((project) => !project.reason);
  return (
    <div className="ex-equip">
      <Button variant="primary" onClick={() => setOpen(true)} disabled={!anyOk} aria-describedby={anyOk ? undefined : "ex-equip-why"}>
        Equip on a project
      </Button>
      {anyOk ? null : (
        <p className="ex-closed" id="ex-equip-why">
          {projects[0]?.reason ?? "No project can take it."}
        </p>
      )}
      <p className="pf-saved" role="status">{message}</p>
      <Drawer open={open} onClose={() => setOpen(false)} title={`Equip ${name}`} side="responsive">
        {open ? (
          <EquipForm
            expeditionId={expeditionId}
            projects={projects}
            onCancel={() => setOpen(false)}
            onDone={() => {
              setOpen(false);
              setMessage("Equipped. Its approved hours now count toward the steps.");
            }}
          />
        ) : null}
      </Drawer>
    </div>
  );
}
