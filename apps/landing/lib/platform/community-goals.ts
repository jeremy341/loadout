// Community goal figures and reward levels. Server only where it reads the database; the rules above the reads are pure.
// A goal's current figure is either the one staff wrote ("manual") or counted here on every read, never written back:
//   - ships: projects shipped for the first time in the goal's window.
//   - approved_hours: whole hours from approval verdicts in the window. A project never counts more than the hours it holds
//     now, so an unship or a downward correction takes them out again.
// Both leave out archived, rejected and banned projects and banned builders, and keep to the goal's track when it has one.
// The window runs from the start day (else the day the goal was created) through the end of the closing or end day.
import { db } from "./db";
import { LIVE_PROJECT } from "./project-shelf";

export const GOAL_METRICS = ["manual", "ships", "approved_hours"] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];
export const GOAL_METRIC_LABELS: Record<GoalMetric, string> = { manual: "Manual count", ships: "Ships", approved_hours: "Approved hours" };
export const goalMetric = (value: string): GoalMetric => GOAL_METRICS.find((metric) => metric === value) ?? "manual";

export const GOAL_REWARD_MAX = 140;
export const GOAL_LEVELS_MAX = 10;

export type GoalLevel = { id: string; threshold: number; reward: string };

export function checkGoalLevel(input: { threshold: number; reward: string }, target: number): { ok: true } | { ok: false; reason: string } {
  if (!Number.isSafeInteger(input.threshold) || input.threshold <= 0 || input.threshold > target) {
    return { ok: false, reason: `A level is a whole number from 1 to the target, ${target}.` };
  }
  const reward = input.reward.trim();
  if (!reward || reward.length > GOAL_REWARD_MAX) return { ok: false, reason: `Write the reward in ${GOAL_REWARD_MAX} characters or fewer.` };
  return { ok: true };
}

type CountedGoal = { metric: string; track: string | null; startsAt: Date | null; endsAt: Date | null; closedAt: Date | null; createdAt: Date; current: number };

const DAY_MS = 86_400_000;

// End and closing days are stored as their first moment, so the whole day counts.
export function goalWindow(goal: Pick<CountedGoal, "startsAt" | "createdAt" | "endsAt" | "closedAt">): { gte: Date; lt?: Date } {
  const last = goal.closedAt ?? goal.endsAt;
  const gte = goal.startsAt ?? goal.createdAt;
  return last ? { gte, lt: new Date(Math.floor(last.getTime() / DAY_MS) * DAY_MS + DAY_MS) } : { gte };
}

const counted = (track: string | null) => ({ ...LIVE_PROJECT, status: { not: "banned" }, owner: { bannedAt: null }, ...(track ? { track } : {}) });

async function approvedHours(goal: CountedGoal): Promise<number> {
  const verdicts = await db().auditEvent.findMany({
    where: { action: "review.verdict", targetType: "project", createdAt: goalWindow(goal), after: { path: ["verdict"], equals: "approved" } },
    select: { targetId: true, after: true },
  });
  const minutes = new Map<string, number>();
  for (const { targetId, after } of verdicts) {
    const added = Number((after as { newMinutes?: unknown } | null)?.newMinutes);
    if (targetId && added > 0) minutes.set(targetId, (minutes.get(targetId) ?? 0) + added);
  }
  if (minutes.size === 0) return 0;
  const projects = await db().project.findMany({ where: { id: { in: [...minutes.keys()] }, ...counted(goal.track) }, select: { id: true, approvedMinutes: true } });
  return Math.floor(projects.reduce((sum, p) => sum + Math.min(p.approvedMinutes, minutes.get(p.id)!), 0) / 60);
}

export async function goalCurrent(goal: CountedGoal): Promise<number> {
  switch (goalMetric(goal.metric)) {
    case "ships":
      return db().project.count({ where: { firstShippedAt: goalWindow(goal), ...counted(goal.track) } });
    case "approved_hours":
      return approvedHours(goal);
    default:
      return goal.current;
  }
}
