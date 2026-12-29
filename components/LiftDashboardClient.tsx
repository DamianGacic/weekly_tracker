"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useLiftData } from "@/lib/store/useLiftData";
import { formatWeekLabel, getWeekStart, weekProgress } from "@/lib/week";
import { liftGoalTotals, setsByLift } from "@/lib/lifts";
import { locate, WEEKS_PER_BLOCK } from "@/lib/calendar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GoalBar, WeekProgressBar } from "@/components/WeekBars";
import { movementStatus } from "@/lib/goals";
import { LiftDialog } from "@/components/LiftDialog";
import { LiftWeekEditor } from "@/components/LiftWeekEditor";

export function LiftDashboardClient() {
  const { store, lifts, sets, setSets, loading, error, createLift } = useLiftData();

  const weekStart = useMemo(() => getWeekStart(new Date()), []);
  const position = useMemo(() => locate(weekStart), [weekStart]);
  const progress = weekProgress(weekStart, new Date());

  const weekSets = useMemo(
    () => sets.filter((set) => new Date(set.logged_at) >= weekStart),
    [sets, weekStart]
  );
  const byLift = useMemo(() => setsByLift(weekSets), [weekSets]);

  // Goal sets done across all lifts, counting only sets that fill a goal line.
  const all = liftGoalTotals(lifts, byLift, weekStart);

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>This week</CardTitle>
          <p className="text-xs text-muted-foreground">
            {formatWeekLabel(weekStart)} ·{" "}
            {position.block === null
              ? "Leftover week"
              : `Block ${position.block}, week ${position.weekInBlock} of ${WEEKS_PER_BLOCK}`}
          </p>
          <WeekProgressBar fraction={progress} />
          {all && (
            <GoalBar
              label="All lifts"
              hint={`${all.complete} of ${all.goals} complete`}
              emptyLabel="No goals set"
              consumed={all.done}
              target={all.total}
              unit=""
              progress={progress}
              status={movementStatus(all.done, all.total, progress)}
              valueLabel={`${all.done} / ${all.total} sets completed`}
            />
          )}
        </CardHeader>
        {!all && lifts.length > 0 && (
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {position.block === null ? (
                "The leftover week isn't part of a 4-week block, so no lift goals fall in it."
              ) : (
                <>
                  No lift goals set for week {position.weekInBlock} of the cycle. Set goals by week
                  in{" "}
                  <Link href="/lifts/list" className="underline underline-offset-2">
                    Your lifts
                  </Link>
                  .
                </>
              )}
            </p>
          </CardContent>
        )}
      </Card>

      <LiftWeekEditor
        lifts={lifts}
        allSets={sets}
        weekSets={weekSets}
        weekStart={weekStart}
        isCurrentWeek
        showGoals
        store={store}
        onSetsChange={setSets}
        emptyLabel={
          lifts.length === 0
            ? "No lifts yet — add your first one with New lift."
            : "Nothing logged this week yet — search above to log a lift."
        }
        actions={<LiftDialog mode="create" onSave={createLift} />}
      />
    </div>
  );
}
