"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ChevronDown, Target } from "lucide-react";
import type { DataStore } from "@/lib/store/types";
import { useAuth, storeFor, STORE_CHANGE_EVENT } from "@/lib/store/AuthProvider";
import { getWeekStart, weekProgress } from "@/lib/week";
import {
  NO_GOALS,
  goalForWeek,
  goalShare,
  movementStatus,
  overallProteinGoal,
  paceLabel,
  weightedProgress,
} from "@/lib/goals";
import { addMacros, portionsByItem, sumMacros } from "@/lib/macros";
import { movementGoalTotals, totalsByMovement } from "@/lib/movement";
import { liftGoalTotals, setsByLift } from "@/lib/lifts";
import { formatAmount } from "@/lib/number";
import { GoalBar } from "@/components/WeekBars";
import { cn } from "@/lib/utils";

// ---- On/off setting, kept in localStorage and shared by the toggle and the bar. ----

const SETTING_KEY = "weekly:overall-bar";
const SETTING_EVENT = "weekly:overall-bar-change";

function readSetting(): boolean {
  try {
    return localStorage.getItem(SETTING_KEY) !== "off";
  } catch {
    return true;
  }
}

function subscribeSetting(onChange: () => void) {
  window.addEventListener(SETTING_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SETTING_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function useOverallBarSetting(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribeSetting, readSetting, () => true);
  function set(next: boolean) {
    try {
      localStorage.setItem(SETTING_KEY, next ? "on" : "off");
    } catch {
      // Private mode etc.: the toggle just won't be remembered.
    }
    window.dispatchEvent(new Event(SETTING_EVENT));
  }
  return [on, set];
}

/** Header button that shows or hides the overall goals bar. */
export function OverallBarToggle() {
  const [on, setOn] = useOverallBarSetting();
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => setOn(!on)}
      title={on ? "Hide overall goal progress" : "Show overall goal progress"}
      aria-label="Overall goal progress"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg",
        on ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
      )}
    >
      <Target className="size-4" />
    </button>
  );
}

// ---- How much each category weighs in the bar, kept in localStorage like the on/off setting. ----

type Category = "protein" | "movement" | "lifts";

const CATEGORIES: { key: Category; label: string }[] = [
  { key: "protein", label: "Protein" },
  { key: "movement", label: "Movement" },
  { key: "lifts", label: "Lifts" },
];

type Weights = Record<Category, number>;

/** Every category counts the same until weights are set. */
const DEFAULT_WEIGHTS: Weights = { protein: 1, movement: 1, lifts: 1 };
const WEIGHTS_KEY = "weekly:overall-weights";

// The raw stored string is the snapshot, so it stays the same between reads.
function readWeightsRaw(): string {
  try {
    return localStorage.getItem(WEIGHTS_KEY) ?? "";
  } catch {
    return "";
  }
}

function parseWeights(raw: string): Weights {
  try {
    const stored = JSON.parse(raw) as Partial<Weights>;
    const weights = { ...DEFAULT_WEIGHTS };
    for (const { key } of CATEGORIES) {
      const value = stored[key];
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) weights[key] = value;
    }
    return weights;
  } catch {
    return DEFAULT_WEIGHTS;
  }
}

function useWeights(): [Weights, (next: Weights) => void] {
  const raw = useSyncExternalStore(subscribeSetting, readWeightsRaw, () => "");
  const weights = useMemo(() => parseWeights(raw), [raw]);
  function set(next: Weights) {
    try {
      localStorage.setItem(WEIGHTS_KEY, JSON.stringify(next));
    } catch {
      // Private mode etc.: the weights just won't be remembered.
    }
    window.dispatchEvent(new Event(SETTING_EVENT));
  }
  return [weights, set];
}

// ---- Progress per category: protein (min), movement reps, lift goal sets. ----

type CategoryProgress = { key: Category; label: string; fraction: number };

/**
 * Each category's progress this week (0..1), the same numbers its own section
 * shows: share of the protein minimum (or the protein goal when no minimum is
 * set), All movements and All lifts. Categories without goals are left out;
 * Calories too, since it's a limit rather than something to reach.
 */
async function loadProgress(store: DataStore, weekStart: Date): Promise<CategoryProgress[]> {
  const inWeek = (iso: string) => new Date(iso) >= weekStart;
  // Each part is optional: one failing to load leaves the rest standing.
  const safe = <T,>(load: Promise<T>, fallback: T) =>
    load.catch((err) => {
      console.error("Overall goals: could not load part of the data:", err);
      return fallback;
    });

  const [goals, items, logs, rawMacros, movements, movementLogs, lifts, liftSets] =
    await Promise.all([
      safe(store.getGoals(), NO_GOALS),
      safe(store.listItems(), []),
      safe(store.listLogs(), []),
      safe(store.listRawMacros(), []),
      safe(store.listMovements(), []),
      safe(store.listMovementLogs(), []),
      safe(store.listLifts(), []),
      safe(store.listLiftSets(), []),
    ]);

  const result: CategoryProgress[] = [];

  const proteinGoal = overallProteinGoal(goals);
  if (proteinGoal) {
    const weekLogs = logs.filter((log) => inWeek(log.consumed_at));
    const weekRaw = rawMacros.filter((entry) => inWeek(entry.consumed_at));
    const protein = addMacros(sumMacros(items, portionsByItem(weekLogs)), weekRaw).protein;
    result.push({
      key: "protein",
      label: goals.proteinMin ? "Protein min" : "Protein",
      fraction: goalShare(protein, goalForWeek(proteinGoal, weekStart)),
    });
  }

  const moveTotals = totalsByMovement(movementLogs.filter((log) => inWeek(log.logged_at)));
  const moves = movementGoalTotals(movements, moveTotals, weekStart);
  if (moves) result.push({ key: "movement", label: "Movement", fraction: moves.fraction });

  const liftTotals = liftGoalTotals(
    lifts,
    setsByLift(liftSets.filter((set) => inWeek(set.logged_at))),
    weekStart
  );
  if (liftTotals) {
    result.push({ key: "lifts", label: "Lifts", fraction: goalShare(liftTotals.done, liftTotals.total) });
  }
  return result;
}

/**
 * One bar for how far along the week's goals are across sections: each
 * category's progress, weighted by the factors set under the bar. Reloads
 * whenever anything is saved, so it follows logging on any page.
 */
export function OverallGoalsBar() {
  const [on] = useOverallBarSetting();
  const [weights, setWeights] = useWeights();
  const { status, syncVersion } = useAuth();
  const store = useMemo(() => storeFor(status), [status]);
  const weekStart = useMemo(() => getWeekStart(new Date()), []);
  const [parts, setParts] = useState<CategoryProgress[] | null>(null);
  const [showWeights, setShowWeights] = useState(false);

  useEffect(() => {
    if (!on || status === "loading") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reload = () =>
      loadProgress(store, weekStart).then((loaded) => {
        if (active) setParts(loaded);
      });
    reload();
    // Taps come in bursts, so wait for a quiet moment before reloading.
    const onChange = () => {
      clearTimeout(timer);
      timer = setTimeout(reload, 600);
    };
    window.addEventListener(STORE_CHANGE_EVENT, onChange);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener(STORE_CHANGE_EVENT, onChange);
    };
  }, [on, store, status, syncVersion, weekStart]);

  if (!on || !parts || parts.length === 0) return null;

  const overall = weightedProgress(parts.map((p) => ({ fraction: p.fraction, weight: weights[p.key] })));
  const complete = parts.filter((p) => p.fraction >= 1).length;
  const progress = weekProgress(weekStart, new Date());
  // Each present category's share of the bar, for showing next to its weight.
  const totalWeight = parts.reduce((sum, p) => sum + weights[p.key], 0);
  const shareOf = (key: Category) =>
    totalWeight > 0 ? weights[key] / totalWeight : 1 / parts.length;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-4 sm:px-6 lg:max-w-4xl">
      <GoalBar
        label="All goals this week"
        hint={`${complete} of ${parts.length} complete`}
        emptyLabel="No goals set"
        consumed={overall}
        target={1}
        unit=""
        progress={progress}
        status={movementStatus(overall, 1, progress)}
        valueLabel={paceLabel(overall, progress)}
      />
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{parts.map((p) => `${p.label} ${Math.round(p.fraction * 100)}%`).join(" · ")}</span>
        <button
          type="button"
          aria-expanded={showWeights}
          onClick={() => setShowWeights((v) => !v)}
          className="flex shrink-0 items-center gap-0.5 rounded outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Weights
          <ChevronDown className={cn("size-3 transition-transform", showWeights && "rotate-180")} />
        </button>
      </div>
      {showWeights && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed px-3 py-2 text-[11px] text-muted-foreground">
          {CATEGORIES.map(({ key, label }) => {
            const present = parts.some((p) => p.key === key);
            return (
              <label key={key} className={cn("flex items-center gap-1.5", !present && "opacity-50")}>
                {label}
                <WeightInput
                  label={`${label} weight`}
                  value={weights[key]}
                  onChange={(value) => setWeights({ ...weights, [key]: value })}
                />
                <span>{present ? `= ${Math.round(shareOf(key) * 100)}%` : "no goals"}</span>
              </label>
            );
          })}
          <button
            type="button"
            onClick={() => setWeights(DEFAULT_WEIGHTS)}
            className="rounded underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Equal
          </button>
        </div>
      )}
    </div>
  );
}

/** A number of 0 or more typed with "." or "," as the decimal separator; NaN for anything else. */
function parseWeight(text: string): number {
  const value = text.trim() === "" ? NaN : Number(text.trim().replace(",", "."));
  return Number.isFinite(value) && value >= 0 ? value : NaN;
}

/** A weight field that can be cleared and retyped; each valid number (0 or more) is saved as typed. */
function WeightInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(() => formatAmount(value));
  // A weight changed from outside (e.g. "Equal") replaces what's typed.
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    if (parseWeight(text) !== value) setText(formatAmount(value));
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const parsed = parseWeight(e.target.value);
        if (!Number.isNaN(parsed)) onChange(parsed);
      }}
      onBlur={() => setText(formatAmount(value))}
      className="h-6 w-12 rounded-md border border-input bg-transparent px-1.5 text-xs text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    />
  );
}
