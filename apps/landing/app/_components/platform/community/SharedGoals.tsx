import { GoalBar } from "@/app/_components/platform/community/GoalBar";
import { utcDay } from "@/app/_components/platform/community/dates";
import type { GoalRow } from "@/lib/platform/community-data";
import { GOAL_METRIC_LABELS } from "@/lib/platform/community";
import type { CSSProperties } from "react";

// The reward levels as stops down one line, which fills up to the goal's figure. The words under each state do not rely on colour.
function RewardTrail({ goal }: Readonly<{ goal: GoalRow }>) {
  return (
    <ol className="cm-trail">
      {goal.levels.map((level, index) => {
        const from = index > 0 ? goal.levels[index - 1].threshold : 0;
        const fill = Math.min(Math.max((goal.current - from) / Math.max(level.threshold - from, 1), 0), 1);
        const reached = goal.current >= level.threshold;
        const ahead = goal.closedAt ? "Not reached" : `${(level.threshold - goal.current).toLocaleString("en-GB")} to go`;
        return (
          <li key={level.id} data-reached={reached ? "true" : undefined} style={{ "--cm-fill": `${Math.round(fill * 100)}%` } as CSSProperties}>
            <span className="cm-stop">{level.threshold.toLocaleString("en-GB")}</span>
            <span className="cm-level-reward">{level.reward}</span>
            <span className="cm-level-state">{reached ? "Reached" : ahead}</span>
          </li>
        );
      })}
    </ol>
  );
}

// The community goals, one row each: title, met or end day, the bar and its figures. A row opens to the goal's text, what it counts
// and its reward levels, whose values are provisional until confirmed. Closed goals keep their place with the day they were met.
export function SharedGoals({ goals }: Readonly<{ goals: readonly GoalRow[] }>) {
  return (
    <section id="goals" className="cm-era-goals" aria-labelledby="cm-goals-title">
      <h2 id="cm-goals-title" className="pf-z-heading">Shared goals</h2>

      {goals.length === 0 ? (
        <p className="cm-empty">No community goal is set yet. The team writes one here when the community has something to work toward together.</p>
      ) : (
        <ol className="cm-goals">
          {goals.map((goal) => (
            <li key={goal.id} data-closed={goal.closedAt !== null ? "true" : undefined}>
              <details>
                <summary>
                  <h3 className="pf-z-heading">{goal.title}</h3>
                  {goal.closedAt ? (
                    <span className="cm-when">Met {utcDay(goal.closedAt)}</span>
                  ) : goal.endsAt ? (
                    <span className="cm-when">Ends {utcDay(goal.endsAt)}</span>
                  ) : null}
                  <GoalBar goal={goal} marks={goal.levels.map((level) => level.threshold)} />
                </summary>
                <div className="cm-goal-body">
                  <p className="cm-goal-text">{goal.body}</p>
                  {goal.metric !== "manual" || goal.track ? (
                    <p className="cm-goal-counts">
                      {[goal.metric !== "manual" ? GOAL_METRIC_LABELS[goal.metric] : null, goal.track ? `${goal.track} only` : null].filter(Boolean).join(" · ")}
                    </p>
                  ) : null}
                  {goal.levels.length > 0 ? (
                    <>
                      <p className="cm-note cm-levels-title">Reward levels (provisional)</p>
                      <RewardTrail goal={goal} />
                    </>
                  ) : null}
                  {goal.closedAt ? <p className="cm-note">This goal is closed.</p> : null}
                </div>
              </details>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
