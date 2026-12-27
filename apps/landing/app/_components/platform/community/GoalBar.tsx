import { goalPercent, goalValueText, type CommunityGoalView } from "@/lib/platform/community";

// A goal as a plain bar with its figures written out beside it: "1,240 of 2,000" and the whole percentage. The fill is decoration:
// the words and the figures carry the meaning, so colour is never the only signal. A mark stands where each reward level is;
// the level list beside the bar says the same in words.
export function GoalBar({ goal, marks = [] }: { goal: Pick<CommunityGoalView, "title" | "current" | "target">; marks?: readonly number[] }) {
  const percent = goalPercent(goal.current, goal.target);
  const text = goalValueText(goal);
  return (
    <div className="cm-goal-meter">
      <div className="cm-bar" role="progressbar" aria-label={goal.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${text}, ${percent}%`}>
        <span className="cm-bar-fill" style={{ width: `${percent}%` }} />
        {marks.map((mark) => (
          <span key={mark} className="cm-bar-mark" aria-hidden="true" style={{ left: `${goalPercent(mark, goal.target)}%` }} />
        ))}
      </div>
      <p className="cm-goal-value">
        <span className="pf-z-label">{text}</span>{" "}
        <span className="cm-goal-pct pf-z-figure">{percent}%</span>
      </p>
    </div>
  );
}
