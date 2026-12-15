import type { Movement, MovementKind, MovementLog } from "@/lib/store/types";
import { goalForWeek } from "@/lib/goals";
import { formatAmount } from "@/lib/number";

/** Display order wherever moves and positions are listed separately. */
export const KINDS: MovementKind[] = ["reps", "time"];

export const KIND_LABELS: Record<MovementKind, { one: string; many: string }> = {
  reps: { one: "Move", many: "Moves" },
  time: { one: "Position", many: "Positions" },
};

/** Position goals are entered and shown in minutes, but stored in seconds like their logs. */
export const GOAL_UNITS: Record<MovementKind, { unit: string; scale: number }> = {
  reps: { unit: " reps", scale: 1 },
  time: { unit: " min", scale: 60 },
};

/** Total amount logged of each movement (reps, or seconds), keyed by movement_id. */
export function totalsByMovement(
  logs: Pick<MovementLog, "movement_id" | "amount">[]
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const log of logs) {
    totals.set(log.movement_id, (totals.get(log.movement_id) ?? 0) + log.amount);
  }
  return totals;
}

/** "45 s", "2 min 30 s", "1 h 5 min". */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours > 0) return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  return rest > 0 ? `${minutes} min ${rest} s` : `${minutes} min`;
}

export function formatMovementAmount(kind: MovementKind, amount: number): string {
  return kind === "reps" ? `${formatAmount(amount)} reps` : formatDuration(amount);
}

/** Seconds from "90", "1:30" (m:ss) or "1:02:30" (h:mm:ss); NaN for anything else. */
export function parseDuration(value: string): number {
  if (value.trim() === "") return NaN;
  const parts = value.split(":").map((part) => Number(part.trim().replace(",", ".")));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return NaN;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

/** Done and target of one unit (reps, or seconds held) across goals; done counts each goal only up to its target. */
export type GoalPool = { done: number; target: number };

/** This week's progress across every movement with a goal. */
export type MovementGoalTotals = {
  reps: GoalPool | null;
  seconds: GoalPool | null;
  goals: number;
  complete: number;
  /** 0..1: the share of the reps pool done, or the average of both pools when there are goals of both kinds. */
  fraction: number;
};

/**
 * Pools every movement goal by unit: reps of moves, seconds of positions.
 * Amounts past a movement's own weekly goal don't count toward the pool, so
 * overdoing one exercise can't make up for another. Null when nothing has a goal.
 */
export function movementGoalTotals(
  movements: Movement[],
  totals: Map<string, number>,
  weekStart: Date
): MovementGoalTotals | null {
  const pools: Record<MovementKind, GoalPool | null> = { reps: null, time: null };
  let goals = 0;
  let complete = 0;
  for (const movement of movements) {
    if (!movement.goal) continue;
    const target = goalForWeek(movement.goal, weekStart);
    const done = Math.min(totals.get(movement.id) ?? 0, target);
    const pool = (pools[movement.kind] ??= { done: 0, target: 0 });
    pool.done += done;
    pool.target += target;
    goals += 1;
    if (done >= target) complete += 1;
  }
  if (goals === 0) return null;
  const shares = KINDS.flatMap((kind) => {
    const pool = pools[kind];
    return pool ? [pool.target > 0 ? pool.done / pool.target : 1] : [];
  });
  return {
    reps: pools.reps,
    seconds: pools.time,
    goals,
    complete,
    fraction: shares.reduce((a, b) => a + b, 0) / shares.length,
  };
}

/** "120 / 300 reps", plus "· 2 min / 5 min held" when there are position goals. */
export function formatMovementGoalTotals({ reps, seconds }: MovementGoalTotals): string {
  const parts: string[] = [];
  if (reps) parts.push(`${formatAmount(Math.round(reps.done))} / ${formatAmount(Math.round(reps.target))} reps`);
  if (seconds) parts.push(`${formatDuration(seconds.done)} / ${formatDuration(seconds.target)} held`);
  return parts.join(" · ");
}
