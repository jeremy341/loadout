"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { loadExpeditionPanel, type ExpeditionPanel } from "@/lib/platform/expedition-actions";
import "../expedition-missions.css";
import { PixelSprite } from "../PixelSprite";
import { EquipButton } from "./EquipButton";
import { missionSprite } from "./mission-art";
import { StepMeter } from "./StepMeter";

// "Expedition" on the project's Toolbelt tab: the one equipped on this project, or the ones it can take now. Locked, finished
// and busy ones are left to the Expeditions page. The state comes from a server action, so the project page itself is unchanged.
export function ProjectExpedition({ projectId }: Readonly<{ projectId: string }>) {
  const [panel, setPanel] = useState<ExpeditionPanel | undefined>(undefined);
  const load = useCallback(() => {
    void loadExpeditionPanel(projectId).then(setPanel);
  }, [projectId]);
  useEffect(() => {
    load();
  }, [load]);

  const current = panel?.availability === "preview" ? panel.current[0] : undefined;
  return (
    <section className="ex-belt" aria-labelledby="project-expedition-heading" id="expedition">
      <h2 id="project-expedition-heading">Expedition</h2>
      {panel === undefined ? (
        <p className="pf-hint" role="status">Loading expeditions.</p>
      ) : panel === null ? (
        <p className="pf-hint">This project was not found.</p>
      ) : panel.availability === "closed" ? (
        <p className="pf-hint">Expeditions are not open yet.</p>
      ) : (
        <>
          <p className="pf-hint">Sample preview. Missions, rewards, and progress are examples, not live data.</p>
          {current ? (
            <div className="ex-item">
              <PixelSprite name={missionSprite(current.expeditionId) ?? "wrench"} />
              <div className="ex-item-main">
                <Link href={`/dashboard/shop/expeditions/${current.expeditionId}`} className="ex-item-name">{current.name}</Link>
                <p className="ex-item-line">{current.finished ? "Finished. It stays on this project." : `Next: ${current.next}`}</p>
                <p className="ex-progress">
                  <StepMeter done={current.stepsDone} total={current.steps} />
                  <span className="ex-progress-text">
                    {current.stepsDone} of {current.steps} steps, {current.hours} of {current.needed} approved H
                  </span>
                </p>
              </div>
              {current.finished ? null : <EquipButton take projectId={projectId} expeditionId={current.expeditionId} label={`Take ${current.name} off this project`} onDone={load} />}
            </div>
          ) : null}
          {current && !current.finished ? null : panel.track === null ? (
            <p className="pf-hint">Pick a track for this project to see the expeditions it can take.</p>
          ) : panel.options.length === 0 ? (
            <p className="pf-hint">No {panel.track} expedition can be equipped here right now.</p>
          ) : (
            <ul className="ex-picker" aria-label={`${panel.track} expeditions`}>
              {panel.options.map((option) => (
                <li className="ex-item" key={option.id}>
                  <div className="ex-item-main">
                    <Link href={`/dashboard/shop/expeditions/${option.id}`} className="ex-item-name">{option.name}</Link>
                    <p className="ex-item-line">{option.summary}</p>
                    <p className="ex-card-facts">
                      About {option.hours} H, {option.steps} steps
                    </p>
                  </div>
                  <EquipButton projectId={projectId} expeditionId={option.id} label={`Equip ${option.name}`} onDone={load} />
                </li>
              ))}
            </ul>
          )}
          <p className="ex-all">
            <Link href="/dashboard/shop/expeditions">All expeditions</Link>
          </p>
        </>
      )}
    </section>
  );
}
