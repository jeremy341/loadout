import { EmptyState } from "@/components/ui/EmptyState";
import { GoalBar } from "@/app/_components/platform/community/GoalBar";
import { utcDay } from "@/app/_components/platform/community/dates";
import type { GoalRow } from "@/lib/platform/community-data";
import { GOAL_METRIC_LABELS } from "@/lib/platform/community-goals";

// The community goals, as they were on the old Goals page: closed goals keep their place with the day they were met, an open goal
// shows its end day when one is set, and each bar is written out in figures. Reward levels are listed under the bar; their
// values are provisional until confirmed.
export function SharedGoals({ goals }: Readonly<{ goals: readonly GoalRow[] }>) {
  return (
    <section id="goals" className="cm-era-goals" aria-labelledby="cm-goals-title">
      <h2 id="cm-goals-title" className="pf-z-heading">Shared goals</h2>
      <p className="cm-era-goals-lead pf-z-note">A goal counts the whole community&apos;s work. It does not rank anyone.</p>

      {goals.length === 0 ? (
        <EmptyState className="pf-paper">No community goal is set yet. The team writes one here when the community has something to work toward together.</EmptyState>
      ) : (
        <ol className="cm-goals">
          {goals.map((goal) => (
            <li className="pf-paper" key={goal.id} data-closed={goal.closedAt !== null ? "true" : undefined}>
              <div className="cm-goal-head">
                <h3 className="pf-z-heading">{goal.title}</h3>
                {goal.closedAt ? (
                  <span className="cm-when">Met {utcDay(goal.closedAt)}</span>
                ) : goal.endsAt ? (
                  <span className="cm-when">Ends {utcDay(goal.endsAt)}</span>
                ) : null}
              </div>
              <p className="cm-goal-text">{goal.body}</p>
              {goal.metric !== "manual" || goal.track ? (
                <p className="cm-goal-counts">
                  {[goal.metric !== "manual" ? GOAL_METRIC_LABELS[goal.metric] : null, goal.track ? `${goal.track} only` : null].filter(Boolean).join(" · ")}
                </p>
              ) : null}
              <GoalBar goal={goal} marks={goal.levels.map((level) => level.threshold)} />
              {goal.levels.length > 0 ? (
                <>
                  <p className="cm-note cm-levels-title">Reward levels (provisional)</p>
                  <ul className="cm-levels">
                    {goal.levels.map((level) => {
                      const reached = goal.current >= level.threshold;
                      return (
                        <li key={level.id} data-reached={reached ? "true" : undefined}>
                          <span className="cm-level-at">{level.threshold.toLocaleString("en-GB")}</span>
                          <span className="cm-level-reward">{level.reward}</span>
                          <span className="cm-level-state">{reached ? "Reached" : "Not yet"}</span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : null}
              {goal.closedAt ? <p className="cm-note">This goal is closed.</p> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
