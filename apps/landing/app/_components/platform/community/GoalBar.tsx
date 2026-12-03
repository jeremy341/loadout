import { goalPercent, goalValueText, type CommunityGoalView } from "@/lib/platform/community";

// A goal as a plain bar with its figures written out beside it: "1,240 of 2,000" and the whole percentage. The fill is decoration:
// the words and the figures carry the meaning, so colour is never the only signal.
export function GoalBar({ goal }: { goal: Pick<CommunityGoalView, "title" | "current" | "target"> }) {
  const percent = goalPercent(goal.current, goal.target);
  const text = goalValueText(goal);
  return (
    <div className="cm-goal-meter">
      <div className="cm-bar" role="progressbar" aria-label={goal.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${text}, ${percent}%`}>
        <span className="cm-bar-fill" style={{ width: `${percent}%` }} />
      </div>
      <p className="cm-goal-value">
        <span className="pf-z-label">{text}</span>{" "}
        <span className="cm-goal-pct pf-z-figure">{percent}%</span>
      </p>
    </div>
  );
}
