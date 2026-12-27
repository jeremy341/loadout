"use client";

import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import type { FormState } from "@/lib/platform/actions";
import type { ProjectCodingTime } from "@/lib/platform/hackatime/data";
import { setProjectHackatimeAction } from "./hackatime-actions";

const idle: FormState = { status: "idle" };

// Search the builder's Hackatime projects and choose which belong to this one. `open` and `approved` mirror the server's lock,
// which decides.
export function HackatimePicker({ projectId, data, open, approved }: Readonly<{ projectId: string; data: ProjectCodingTime; open: boolean; approved: boolean }>) {
  const [state, submit, pending] = useActionState(setProjectHackatimeAction, idle);
  const [picked, setPicked] = useState(() => data.projects.filter((project) => project.here).map((project) => project.name));
  const [query, setQuery] = useState("");
  // The ones already on this project lead, in the order the page loaded with, so a tick never moves a row under the pointer.
  const [ordered] = useState(() => [...data.projects].sort((a, b) => Number(b.here) - Number(a.here)).map((project) => project.name));

  if (data.projects.length === 0) {
    return <p className="pf-muted">{data.connected ? "Hackatime has not sent any projects yet." : "Hackatime isn't connected yet. Your projects will be listed here to choose from once it is."}</p>;
  }
  const needle = query.trim().toLowerCase();
  const shown = data.projects
    .filter((project) => project.name.toLowerCase().includes(needle))
    .sort((a, b) => ordered.indexOf(a.name) - ordered.indexOf(b.name));
  const hours = Math.round(data.projects.filter((project) => picked.includes(project.name)).reduce((sum, project) => sum + project.hours, 0) * 10) / 10;
  return (
    <form
      className="pf-ct-picker"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData();
        form.set("projectId", projectId);
        for (const name of picked) form.append("hackatimeProjectName", name);
        startTransition(() => submit(form));
      }}
    >
      <label className="pf-sr" htmlFor="pf-ct-search">Search your Hackatime projects</label>
      <input
        id="pf-ct-search"
        className="pf-ct-search"
        type="search"
        placeholder="Search your Hackatime projects"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        // Enter in the search box must not save.
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
      />
      <ul aria-label="Your Hackatime projects">
        {shown.map((project) => (
          <li key={project.name}>
            <label className="pf-ct-row">
              <input
                type="checkbox"
                checked={picked.includes(project.name)}
                disabled={!open || (project.here ? approved : !data.connected)}
                onChange={(event) => setPicked((now) => (event.target.checked ? [...now, project.name] : now.filter((name) => name !== project.name)))}
              />
              <span className="pf-ct-name">
                {project.name}
                {project.elsewhere ? <small>On {project.elsewhere}. Choosing it moves it here.</small> : null}
              </span>
              <span className="pf-ct-hours">{project.hours} H</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="pf-ct-foot">
        <p className="pf-muted" role="status">
          {shown.length === 0 ? `No Hackatime project matches "${query.trim()}". ` : ""}
          {picked.length} chosen, {hours} H
        </p>
        {open ? <Button type="submit" variant="secondary" loading={pending} loadingLabel="Saving">Save Hackatime projects</Button> : <p className="pf-muted">These can&apos;t change while the project is submitted or approved.</p>}
      </div>
      {state.status !== "idle" ? <Callout tone={state.status === "error" ? "error" : "success"} live>{state.message}</Callout> : null}
    </form>
  );
}
