"use client";

import { startTransition, useActionState, useState } from "react";
import { mapHackatimeAction } from "@/app/(platform)/dashboard/(shell)/projects/[id]/collaborator-actions";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import type { FormState } from "@/lib/platform/actions";
import type { HackatimePanelData } from "@/lib/platform/hackatime/oauth-data";
import { HackatimeProjects } from "./HackatimeProjects";
import "./wizard.css";
import "./wizard-finish.css";

const idle: FormState = { status: "idle" };

// A teammate's own Hackatime projects for a team project, so their time is read with the ship.
export function TeamHackatime({ projectId, data, kept }: Readonly<{ projectId: string; data: HackatimePanelData; kept: readonly string[] }>) {
  const [state, submit, pending] = useActionState(mapHackatimeAction, idle);
  const [picked, setPicked] = useState<string[]>([]);
  const names = picked.filter((name) => !kept.includes(name));
  // Sent by hand: a form action resets the form afterwards, which would untick the boxes that are now on the project.
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => submit(data));
      }}
    >
      <input type="hidden" name="projectId" value={projectId} />
      {names.map((name) => <input key={name} type="hidden" name="hackatimeProjectName" value={name} />)}
      <HackatimeProjects
        data={data}
        picked={picked}
        kept={kept}
        pickedHint="Once added, they stay on this project."
        onPick={(name, checked) => setPicked((now) => (checked ? [...now, name] : now.filter((entry) => entry !== name)))}
      />
      {data.state === "ready" && <p className="pf-hint">After connecting, come back to this page to pick your projects.</p>}
      {names.length > 0 && <Button type="submit" loading={pending} loadingLabel="Adding">Add to this project</Button>}
      {state.status !== "idle" && <Callout tone={state.status === "error" ? "error" : "success"} live>{state.message}</Callout>}
    </form>
  );
}
