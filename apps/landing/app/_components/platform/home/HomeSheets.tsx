import type { CSSProperties } from "react";
import Link from "next/link";
import { eraProgress, type EraSummary } from "@/lib/platform/community";
import type { homeOverview, homeSummary } from "@/lib/platform/home-data";
import { phaseOf } from "@/lib/platform/project-status";
import { projectStatusLabel } from "@/lib/platform/projects";
import { hoursToNextLevel, type TrackProgress } from "@/lib/platform/progress";
import { trackSlug } from "@/lib/platform/tracks";
import { PixelSprite } from "../PixelSprite";
import { OrePrice, ShopPhoto } from "../ShopCard";
import { TrackIcon } from "../TrackIcon";

type Summary = Awaited<ReturnType<typeof homeSummary>>;

const METER_BLOCKS = 20;
const ore = (amount: number) => amount.toLocaleString("en-GB");

// The first saved shop item and how far the confirmed Ore gets. With nothing saved, the way to the Shop.
export function HomeGoal({ goal, pending }: Readonly<{ goal: Summary["goal"]; pending: number }>) {
  if (!goal) {
    return (
      <Link className="pf-home-link pf-paper pf-boil" href="/dashboard/shop">
        <h2 className="pf-z-heading">Working towards</h2>
        <PixelSprite className="pf-home-crate pf-z-ornament" name="parcel" />
        <span>Nothing saved yet.</span>
        <span className="pf-home-go">
          Browse the Shop <span aria-hidden="true">&rarr;</span>
        </span>
      </Link>
    );
  }
  const { item, price, lock, percent, left } = goal;
  const filled = (percent / 100) * METER_BLOCKS;
  return (
    <Link className="pf-home-link pf-paper pf-boil" href={`/dashboard/shop/${item.id}`}>
      <h2 className="pf-z-heading">Working towards</h2>
      <span className="pf-home-goal">
        <ShopPhoto item={item} large />
        <span className="pf-home-goal-text">
          <span className="pf-home-item">{item.name}</span>
          <OrePrice base={price.base} final={price.final} />
          {lock ? <span>Needs {lock.track} LV.{lock.level}</span> : null}
        </span>
      </span>
      <span className="pf-home-meter" aria-hidden="true">
        {Array.from({ length: METER_BLOCKS }, (_, index) => (
          <i key={index} style={{ "--fill": `${Math.round(Math.min(1, Math.max(0, filled - index)) * 100)}%` } as CSSProperties} />
        ))}
      </span>
      <span>{left === 0 ? "You have enough confirmed Ore." : `${ore(left)} Ore to go`}</span>
      {left > 0 && pending > 0 ? <span className="pf-z-label">{ore(pending)} more is pending review.</span> : null}
      <span className="pf-z-label pf-home-foot">Provisional price. Ordering isn&apos;t open.</span>
    </Link>
  );
}

export function HomeTracks({ tracks }: Readonly<{ tracks: readonly TrackProgress[] }>) {
  return (
    <section className="pf-home-loadout pf-paper" aria-labelledby="pf-home-tracks-label">
      <h2 id="pf-home-tracks-label" className="pf-z-heading">Your loadout</h2>
      <ul className="pf-home-tracks">
        {tracks.map((row) => {
          const left = hoursToNextLevel(row.approved);
          return (
            <li key={row.track}>
              <Link className="pf-home-track" data-track={trackSlug(row.track)} href={`/dashboard/tracks/${trackSlug(row.track)}`}>
                <TrackIcon track={row.track} large />
                <span className="pf-home-track-text">
                  <span className="pf-home-track-name">{row.track}</span>
                  <span className="pf-z-figure">LV.{row.level}</span>
                  <span className="pf-z-label">{left === null ? "Top level" : `${left} H to the next`}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type Overview = Awaited<ReturnType<typeof homeOverview>>;

export function HomeProjects({ others, total }: Readonly<{ others: Overview["others"]; total: number }>) {
  return (
    <section className="pf-home-list pf-paper" aria-labelledby="pf-home-projects-label">
      <div className="pf-home-list-head">
        <h2 id="pf-home-projects-label" className="pf-z-heading">Other projects</h2>
        {total > 0 ? <Link href="/dashboard/projects">All {total}</Link> : null}
      </div>
      {others.length === 0 ? (
        <p>No other projects yet.</p>
      ) : (
        <ul>
          {others.slice(0, 3).map((project) => (
            <li key={project.id}>
              <Link href={`/dashboard/projects/${project.id}`}>
                {project.track ? <TrackIcon track={project.track} /> : null}
                <span className="pf-home-row">
                  <span className="pf-home-item">{project.title}</span>
                  <span className="pf-z-label">
                    {projectStatusLabel(project.status)}
                    {phaseOf(project.status) === "open" && project.track ? ` · ${project.track}` : null}
                  </span>
                </span>
                <span aria-hidden="true">&rarr;</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// This Era's points (when there is an Era) over the builder's latest journal entries.
export function HomeLatest({ era, sample, entries }: Readonly<{ era: EraSummary | null; sample: boolean; entries: Overview["entries"] }>) {
  const progress = era ? eraProgress(era) : null;
  return (
    <section className="pf-home-list pf-paper" aria-labelledby="pf-home-latest-label">
      <div className="pf-home-list-head">
        <h2 id="pf-home-latest-label" className="pf-z-heading">{progress ? `This Era: ${progress.current}` : "Latest"}</h2>
        {progress ? <Link href="/dashboard/community">{sample ? "Sample preview" : "Community"}</Link> : null}
      </div>
      {era && progress ? (
        <>
          <span className="pf-home-meter" aria-hidden="true">
            {Array.from({ length: METER_BLOCKS }, (_, index) => (
              <i key={index} style={{ "--fill": `${Math.round(Math.min(1, Math.max(0, (progress.percent / 100) * METER_BLOCKS - index)) * 100)}%` } as CSSProperties} />
            ))}
          </span>
          <p>
            {progress.pointsText}, from everyone.{sample ? " Example figures." : ""}
          </p>
        </>
      ) : null}
      {entries.length === 0 ? (
        <p>No journal entries yet.</p>
      ) : (
        <ul>
          {entries.map((entry) => (
            <li key={entry.id}>
              <Link href={`/dashboard/projects/${entry.project.id}`}>
                <span className="pf-home-date">{entry.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</span>
                <span className="pf-home-row">
                  <span className="pf-home-item">{entry.title}</span>
                  <span className="pf-z-label">
                    {Math.round(entry.hours * 100) / 100} H on {entry.project.title}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
