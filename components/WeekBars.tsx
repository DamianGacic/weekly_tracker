import type { GoalStatus, Severity } from "@/lib/goals";
import { round1 } from "@/lib/macros";
import { cn } from "@/lib/utils";

// Every 12h across the week, Mon 00:00 through the following Mon 00:00.
const WEEK_MARKERS = [
  "Mon", "12pm", "Tue", "12pm", "Wed", "12pm", "Thu",
  "12pm", "Fri", "12pm", "Sat", "12pm", "Sun", "12pm", "Mon",
];

export function WeekProgressBar({ fraction }: { fraction: number }) {
  const percent = Math.round(Math.min(Math.max(fraction, 0), 1) * 100);
  return (
    <div className="mt-1.5">
      <div
        role="progressbar"
        aria-label="Portion of the week elapsed"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        title={`${percent}% of the week elapsed`}
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <div className="mt-1 flex justify-between">
        {WEEK_MARKERS.map((label, i) => (
          <div key={i} className="flex flex-col items-center gap-0.5">
            <span className="h-1 w-px bg-border" />
            <span className="text-[9px] leading-none whitespace-nowrap text-muted-foreground">
              {label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const STATUS_COLORS: Record<GoalStatus, string> = {
  green: "bg-green-500",
  yellow: "bg-yellow-400",
  red: "bg-red-500",
};

// Tailwind's green-500, yellow-400 and red-500, as oklch (lightness, chroma, hue).
const SCALE_STOPS = [
  [0.723, 0.219, 149.6],
  [0.852, 0.199, 91.9],
  [0.637, 0.237, 25.3],
] as const;

/** Bar color for a severity: green at 0, yellow at 0.5, red at 1, blended in between. */
export function severityColor(severity: Severity): string {
  const s = Math.min(Math.max(severity, 0), 1) * 2;
  const i = Math.min(Math.floor(s), 1);
  const t = s - i;
  const [a, b] = [SCALE_STOPS[i], SCALE_STOPS[i + 1]];
  const mix = (k: number) => a[k] + (b[k] - a[k]) * t;
  return `oklch(${mix(0)} ${mix(1)} ${mix(2)})`;
}

/**
 * Same size and scale as the week bar: full = the whole weekly goal, so its
 * fill lines up against how much of the week has passed. The tick marks the
 * pro-rata share for right now.
 */
export function GoalBar({
  label,
  hint,
  emptyLabel,
  consumed,
  target,
  unit,
  progress,
  status,
  valueLabel,
  marker,
}: {
  label: string;
  /** Shown in lighter text after the label, e.g. what tapping the bar logs. */
  hint?: string;
  emptyLabel: string;
  consumed: number;
  target: number | null;
  unit: string;
  progress: number;
  /** A step color, or a sliding-scale severity (see `severityColor`). */
  status: GoalStatus | Severity | null;
  /** Replaces the default "consumed / target" text on the right. */
  valueLabel?: string;
  /** A second line on the bar, e.g. a pro-rata minimum: `at` is its share of the bar (0..1). */
  marker?: { at: number; label: string };
}) {
  const fraction = target === null ? 0 : target > 0 ? Math.min(consumed / target, 1) : consumed > 0 ? 1 : 0;
  const percent = Math.round(fraction * 100);
  const pacePercent = Math.min(Math.max(progress, 0), 1) * 100;
  return (
    <div className={cn("mt-2", marker && "pb-2.5")}>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground">
          {label}
          {hint && <span className="ml-1.5 text-muted-foreground/70">{hint}</span>}
        </span>
        {target === null ? (
          <span className="text-muted-foreground">{emptyLabel}</span>
        ) : valueLabel !== undefined ? (
          <span>{valueLabel}</span>
        ) : (
          <span>
            {round1(consumed)} / {round1(target)}
            {unit}
          </span>
        )}
      </div>
      <div className="relative">
        <div
          role="progressbar"
          aria-label={`${label} so far this week`}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          title={
            target === null
              ? undefined
              : `${round1(target * progress)}${unit} would be right on pace by now`
          }
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        >
          {status !== null && (
            <div
              className={cn("h-full rounded-full", typeof status === "string" && STATUS_COLORS[status])}
              style={{
                width: `${fraction * 100}%`,
                backgroundColor: typeof status === "number" ? severityColor(status) : undefined,
              }}
            />
          )}
        </div>
        {target !== null && (
          <span
            aria-hidden
            className="absolute -top-0.5 h-2.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground/60"
            style={{ left: `${pacePercent}%` }}
          />
        )}
        {marker && (
          <span
            title={marker.label}
            className="absolute -top-1 flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${Math.min(Math.max(marker.at, 0), 1) * 100}%` }}
          >
            <span className="h-3.5 w-px bg-sky-500" />
            <span className="text-[9px] leading-none text-sky-600 dark:text-sky-400">min</span>
          </span>
        )}
      </div>
    </div>
  );
}
