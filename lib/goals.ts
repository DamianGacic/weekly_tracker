import type { Goal, Goals } from "@/lib/store/types";

export const NO_GOALS: Goals = { protein: null, proteinMin: null, calories: null };

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

/** Bar color for a goal's progress so far this week. */
export type GoalStatus = "green" | "yellow" | "red";

/**
 * The goal's target for the week starting `weekStart`: `value` for its
 * anchor week, then `step` applied once per week since — a flat amount, or a
 * percentage of the previous week's value (so percent steps compound).
 */
export function goalForWeek(goal: Goal, weekStart: Date): number {
  // Rounded so a DST change between the two Mondays can't knock it off by one.
  const weeks = Math.max(
    0,
    Math.round((weekStart.getTime() - new Date(goal.anchorWeek).getTime()) / MS_PER_WEEK)
  );
  const target =
    goal.stepMode === "percent"
      ? goal.value * Math.pow(1 + goal.step / 100, weeks)
      : goal.value + goal.step * weeks;
  return Math.max(0, target);
}

/**
 * How far off a goal is, as a sliding scale: 0 is fine (green), 0.5 is
 * borderline (yellow), 1 is clearly off (red). Values in between blend.
 */
export type Severity = number;

/** Piecewise-linear 0 → 0.5 → 1 through three anchor points of `x`, in either direction. */
function slide(x: number, green: number, yellow: number, red: number): Severity {
  const t = (x - green) / (yellow - green);
  if (t <= 0) return 0;
  if (t <= 1) return t / 2;
  return Math.min(0.5 + (x - yellow) / (red - yellow) / 2, 1);
}

/**
 * Calories are a limit, judged against its pro-rata share for the part of the
 * week gone ("pace"): green at 90% of pace or less, yellow right on pace, red
 * from 115% of pace, blending in between.
 */
export function calorieSeverity(consumed: number, weeklyLimit: number, progress: number): Severity {
  const expected = weeklyLimit * progress;
  if (consumed <= 0) return 0;
  if (expected <= 0) return 1;
  return slide(consumed / expected, 0.9, 1, 1.15);
}

/**
 * Protein is a target: green once the weekly goal is reached or while on pace
 * or ahead, yellow at 85% of pace, red at 70% of pace or less, blending in between.
 */
export function proteinSeverity(consumed: number, weeklyGoal: number, progress: number): Severity {
  const expected = weeklyGoal * progress;
  if (consumed >= weeklyGoal || expected <= 0) return 0;
  return slide(consumed / expected, 1, 0.85, 0.7);
}

/**
 * Movement, lift and overall goals are targets, in three steps: green once the
 * whole weekly goal is reached; until then red when more than 25% behind pace,
 * yellow otherwise (close to it or ahead).
 */
export function movementStatus(consumed: number, weeklyGoal: number, progress: number): GoalStatus {
  if (consumed > 0 && consumed >= weeklyGoal) return "green";
  return consumed < weeklyGoal * progress * 0.75 ? "red" : "yellow";
}

/** How much of one target is done, 0..1: going past it doesn't count extra. */
export function goalShare(done: number, target: number): number {
  return target > 0 ? Math.min(done / target, 1) : 1;
}

/** The protein goal the All goals bar measures: the minimum, or the full goal when no minimum is set. */
export function overallProteinGoal(goals: Goals): Goal | null {
  return goals.proteinMin ?? goals.protein;
}

/**
 * Overall progress from each category's progress (0..1) and its weight: the
 * weighted average, so with weights 0.4 / 0.4 / 0.2 a full first and second
 * category give 80%. Weights are relative, and only categories present count,
 * so the rest still add up to 100%. If they all weigh 0, they count equally.
 */
export function weightedProgress(parts: { fraction: number; weight: number }[]): number {
  if (parts.length === 0) return 0;
  const totalWeight = parts.reduce((sum, p) => sum + p.weight, 0);
  if (totalWeight <= 0) return parts.reduce((sum, p) => sum + p.fraction, 0) / parts.length;
  return parts.reduce((sum, p) => sum + p.fraction * p.weight, 0) / totalWeight;
}

/** "40% done · 52% of week gone", the text on the right of an "All …" bar. */
export function paceLabel(done: number, progress: number): string {
  return `${Math.round(done * 100)}% done · ${Math.round(progress * 100)}% of week gone`;
}
