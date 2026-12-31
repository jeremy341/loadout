import Link from "next/link";
import type { ReactNode } from "react";
import { MAX_COLLABORATORS } from "@/lib/platform/collaborators";
import { projectTabHref } from "@/lib/platform/project-tabs";
import { linkName } from "@/lib/platform/search-view";
import { TOOLBELT_MAX_PER_PROJECT } from "@/lib/platform/toolbelt";
import { PixelSprite } from "./PixelSprite";
import { ProjectTabLink } from "./ProjectTabs";

export type ProjectLoadoutProps = Readonly<{
  base: string;
  repoUrl: string | null;
  demoUrl: string | null;
  equipped: { id: string; title: string; status: string }[];
  slotsClosed: boolean;
  collaborators: { handle: string; status: string }[];
  // A Hardware project has a tab of its own, and on the journal this is the only visible way to it.
  hardware: boolean;
  // The project can still be changed, so an empty Source slot leads to where the link is added.
  open: boolean;
}>;

// A solid slot holds something. A dashed one is free, or waits for someone else's answer (a tool's maker, an invited builder).
function Slot({ filled = false, sprite, note, children }: Readonly<{ filled?: boolean; sprite?: string; note?: string | null; children?: ReactNode }>) {
  return (
    <span className="pf-slot pf-lo-slot" data-filled={filled ? "true" : undefined}>
      {sprite ? <PixelSprite name={sprite} /> : null}{" "}
      {children ? (
        <span className="pf-lo-text">
          <span className="pf-lo-name">{children}</span>{" "}
          {note ? <span className="pf-lo-note">{note}</span> : null}
        </span>
      ) : null}
    </span>
  );
}

const Free = ({ add = true }: Readonly<{ add?: boolean }>) => (
  <span className="pf-slot pf-lo-slot pf-lo-free" aria-hidden="true">{add ? "+" : null}</span>
);

function LinkSlot({ label, sprite, url }: Readonly<{ label: string; sprite: string; url: string }>) {
  const { name, where } = linkName(url);
  return (
    <a className="pf-lo" href={url} target="_blank" rel="noopener noreferrer">
      <span className="pf-lo-head">{label}</span>{" "}
      <span className="pf-lo-slots"><Slot filled sprite={sprite} note={where}>{name}</Slot></span>
    </a>
  );
}

// What the project carries, as slots under its cover: the source and demo, the tools it equips with the free slots left, the hardware
// tab and the people on it. Each group is one link.
export function ProjectLoadout({ base, repoUrl, demoUrl, equipped, slotsClosed, collaborators, hardware, open }: ProjectLoadoutProps) {
  const free = Math.max(0, TOOLBELT_MAX_PER_PROJECT - equipped.length);
  const freeWords = slotsClosed ? (equipped.length === 0 ? "Nothing equipped" : null) : free === 0 ? null : free === 1 ? "1 free slot" : `${free} free slots`;
  const people = collaborators.map((person) => (person.status === "invited" ? `${person.handle} (invited)` : person.handle)).join(", ");
  const settings = projectTabHref(base, "settings");

  return (
    <ul className="pf-show-row" aria-label="Loadout" data-testid="project-loadout">
      <li>
        {repoUrl ? (
          <LinkSlot label="Source" sprite="code" url={repoUrl} />
        ) : open ? (
          <Link className="pf-lo" href={settings}>
            <span className="pf-lo-head">Source</span>{" "}
            <span className="pf-lo-slots"><Free /></span>{" "}
            <span className="pf-sr">Add the source link</span>
          </Link>
        ) : (
          <p className="pf-lo">
            <span className="pf-lo-head">Source</span>{" "}
            <span className="pf-lo-slots"><Free add={false} /></span>{" "}
            <span className="pf-sr">No source link</span>
          </p>
        )}
      </li>
      {demoUrl ? <li><LinkSlot label="Demo" sprite="laptop" url={demoUrl} /></li> : null}
      <li>
        <ProjectTabLink tab="toolbelt" href={projectTabHref(base, "toolbelt")} className="pf-lo">
          <span className="pf-lo-head">Toolbelt</span>{" "}
          <span className="pf-lo-slots">
            {equipped.map((use) => (
              <Slot key={use.id} filled={use.status === "confirmed"} sprite="wrench" note={use.status === "confirmed" ? null : use.status}>{use.title}</Slot>
            ))}
            {Array.from({ length: free }, (_, index) => <Free key={index} add={!slotsClosed} />)}
          </span>{" "}
          {freeWords ? <span className="pf-sr">{freeWords}</span> : null}
        </ProjectTabLink>
      </li>
      {hardware ? (
        <li>
          <ProjectTabLink tab="hardware" href={projectTabHref(base, "hardware")} className="pf-lo">
            <span className="pf-lo-head">Hardware</span>{" "}
            <span className="pf-lo-slots"><Slot filled sprite="board">Costs</Slot></span>
          </ProjectTabLink>
        </li>
      ) : null}
      <li>
        <Link className="pf-lo" href={settings}>
          <span className="pf-lo-head">{people ? `With ${people}` : "Invite a collaborator"}</span>{" "}
          <span className="pf-lo-slots" aria-hidden="true">
            {collaborators.map((person) => (
              <span key={person.handle} className="pf-slot pf-lo-slot pf-lo-person" data-filled={person.status === "invited" ? undefined : "true"}>
                {(Array.from(person.handle)[0] ?? "?").toUpperCase()}
              </span>
            ))}
            {collaborators.length < MAX_COLLABORATORS ? <Free /> : null}
          </span>{" "}
          {people ? <span className="pf-sr">Manage collaborators</span> : null}
        </Link>
      </li>
    </ul>
  );
}
