import { EmptyState } from "@/components/ui/EmptyState";
import { GoalBar } from "@/app/_components/platform/community/GoalBar";
import { utcDay } from "@/app/_components/platform/community/dates";
import type { GoalRow } from "@/lib/platform/community-data";

// The community goals, as they were on the old Goals page: closed goals keep their place with the day they were met, an open goal
// shows its end day when one is set, and each bar is written out in figures. The figures are staff-written; nothing counts up.
export function SharedGoals({ goals }: Readonly<{ goals: readonly GoalRow[] }>) {
  return (
    <section id="goals" className="cm-era-goals" aria-labelledby="cm-goals-title">
      <h2 id="cm-goals-title" className="pf-z-heading">Shared goals</h2>
      <p className="cm-era-goals-lead pf-z-note">A goal counts the whole community&apos;s approved work. It does not rank anyone.</p>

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
              <GoalBar goal={goal} />
              {goal.closedAt ? <p className="cm-note">This goal is closed. Its figures stand as they were met.</p> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
