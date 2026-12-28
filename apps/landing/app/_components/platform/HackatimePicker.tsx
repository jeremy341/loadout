"use client";

import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import type { FormState } from "@/lib/platform/actions";
import type { ProjectCodingTime } from "@/lib/platform/hackatime/data";
import { setProjectHackatimeAction } from "./hackatime-actions";

const idle: FormState = { status: "idle" };

type CodingProject = ProjectCodingTime["projects"][number];

// The projects whose name holds the search, in the order the page loaded with.
function visibleProjects(projects: readonly CodingProject[], query: string, ordered: readonly string[]): CodingProject[] {
  const needle = query.trim().toLowerCase();
  return projects.filter((project) => project.name.toLowerCase().includes(needle)).sort((a, b) => ordered.indexOf(a.name) - ordered.indexOf(b.name));
}

// The chosen projects' hours, to one decimal.
function pickedHours(projects: readonly CodingProject[], picked: readonly string[]): number {
  return Math.round(projects.filter((project) => picked.includes(project.name)).reduce((sum, project) => sum + project.hours, 0) * 10) / 10;
}

// A row is locked while the project is not open, once approved time is on it, or when Hackatime is not connected to add more.
function rowLocked(project: CodingProject, lock: { open: boolean; approved: boolean; connected: boolean }): boolean {
  if (!lock.open) return true;
  return project.here ? lock.approved : !lock.connected;
}

function ProjectRow({ project, checked, locked, onToggle }: Readonly<{ project: CodingProject; checked: boolean; locked: boolean; onToggle: (on: boolean) => void }>) {
  return (
    <li>
      <label className="pf-ct-row">
        <input type="checkbox" checked={checked} disabled={locked} onChange={(event) => onToggle(event.target.checked)} />
        <span className="pf-ct-name">
          {project.name}
          {project.elsewhere ? <small>On {project.elsewhere}. Choosing it moves it here.</small> : null}
        </span>
        <span className="pf-ct-hours">{project.hours} H</span>
      </label>
    </li>
  );
}

function PickerResult({ state }: Readonly<{ state: FormState }>) {
  if (state.status === "idle") return null;
  return <Callout tone={state.status === "error" ? "error" : "success"} live>{state.message}</Callout>;
}

// The count and hours chosen, and Save while the project is open.
function PickerFoot({ summary, open, pending }: Readonly<{ summary: string; open: boolean; pending: boolean }>) {
  return (
    <div className="pf-ct-foot">
      <p className="pf-muted" role="status">{summary}</p>
      {open ? <Button type="submit" variant="secondary" loading={pending} loadingLabel="Saving">Save Hackatime projects</Button> : <p className="pf-muted">These can&apos;t change while the project is submitted or approved.</p>}
    </div>
  );
}

function NoHackatimeProjects({ connected }: Readonly<{ connected: boolean }>) {
  return <p className="pf-muted">{connected ? "Hackatime has not sent any projects yet." : "Hackatime isn't connected yet. Your projects will be listed here to choose from once it is."}</p>;
}

// Search the builder's Hackatime projects and choose which belong to this one. `open` and `approved` mirror the server's lock,
// which decides.
export function HackatimePicker({ projectId, data, open, approved }: Readonly<{ projectId: string; data: ProjectCodingTime; open: boolean; approved: boolean }>) {
  const [state, submit, pending] = useActionState(setProjectHackatimeAction, idle);
  const [picked, setPicked] = useState(() => data.projects.filter((project) => project.here).map((project) => project.name));
  const [query, setQuery] = useState("");
  // The ones already on this project lead, in the order the page loaded with, so a tick never moves a row under the pointer.
  const [ordered] = useState(() => [...data.projects].sort((a, b) => Number(b.here) - Number(a.here)).map((project) => project.name));

  if (data.projects.length === 0) return <NoHackatimeProjects connected={data.connected} />;
  const shown = visibleProjects(data.projects, query, ordered);
  const lock = { open, approved, connected: data.connected };
  const toggle = (name: string, on: boolean) => setPicked((now) => (on ? [...now, name] : now.filter((entry) => entry !== name)));
  const save = () => {
    const form = new FormData();
    form.set("projectId", projectId);
    for (const name of picked) form.append("hackatimeProjectName", name);
    startTransition(() => submit(form));
  };
  return (
    <form
      className="pf-ct-picker"
      onSubmit={(event) => {
        event.preventDefault();
        save();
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
          <ProjectRow key={project.name} project={project} checked={picked.includes(project.name)} locked={rowLocked(project, lock)} onToggle={(on) => toggle(project.name, on)} />
        ))}
      </ul>
      <PickerFoot summary={`${shown.length === 0 ? `No Hackatime project matches "${query.trim()}". ` : ""}${picked.length} chosen, ${pickedHours(data.projects, picked)} H`} open={open} pending={pending} />
      <PickerResult state={state} />
    </form>
  );
}
