"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { CalendarEvent } from "@/lib/store/types";
import { useCalendarData } from "@/lib/store/useCalendarData";
import { getWeekStart, localDateKey, weekDays } from "@/lib/week";
import {
  addDays,
  calendarYear,
  eventsByDay,
  formatRange,
  formatShortDate,
  formatTime,
  fromMinutes,
  isSameDay,
  layoutTimedEvents,
  locate,
  nextPeriod,
  periodLabel,
  previousPeriod,
  startOfDay,
  toMinutes,
  WEEKS_PER_BLOCK,
} from "@/lib/calendar";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/GoalFields";
import { EventDialog, type EventDraft } from "@/components/EventDialog";

type View = "year" | "block" | "week" | "day";

const VIEW_OPTIONS: { value: View; label: string }[] = [
  { value: "year", label: "Year" },
  { value: "block", label: "4 weeks" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
];

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Events = Map<string, CalendarEvent[]>;

/** What every view needs to show events and let them be opened or added. */
type ViewProps = {
  today: Date;
  events: Events;
  openDay: (day: Date) => void;
  createOn: (day: Date, start?: string | null) => void;
  edit: (event: CalendarEvent) => void;
};

export function CalendarClient() {
  const { events, loading, error, createEvent, updateEvent, deleteEvent } = useCalendarData();
  const today = useMemo(() => startOfDay(new Date()), []);
  const [view, setView] = useState<View>("block");
  const [cursor, setCursor] = useState(today);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const byDay = useMemo(() => eventsByDay(events), [events]);

  const move = (direction: 1 | -1) => setCursor((c) => step(view, c, direction));

  // ← / → step through the current view, T jumps to today.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (draft || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") setCursor((c) => step(view, c, -1));
      else if (e.key === "ArrowRight") setCursor((c) => step(view, c, 1));
      else if (e.key === "t" || e.key === "T") setCursor(today);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draft, today, view]);

  if (loading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (error) return <p className="text-sm text-destructive">{error}</p>;

  const viewProps: ViewProps = {
    today,
    events: byDay,
    openDay: (day) => {
      setCursor(day);
      setView("day");
    },
    createOn: (day, start = "09:00") =>
      setDraft({
        mode: "create",
        day: localDateKey(day),
        start,
        end: start === null ? null : fromMinutes(toMinutes(start) + 60),
      }),
    edit: (event) => setDraft({ mode: "edit", event }),
  };

  const { title, subtitle } = heading(view, cursor);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setCursor(today)} title="Today (T)">
            Today
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => move(-1)} aria-label="Previous" title="Previous (←)">
            <ChevronLeft />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => move(1)} aria-label="Next" title="Next (→)">
            <ChevronRight />
          </Button>
          <div className="ml-1 min-w-0">
            <h1 className="text-base leading-tight font-semibold">{title}</h1>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Segmented label="Calendar view" value={view} onChange={setView} options={VIEW_OPTIONS} />
          <Button size="sm" onClick={() => viewProps.createOn(cursor)}>
            <Plus />
            New
          </Button>
        </div>
      </div>

      {view === "year" && <YearView year={locate(cursor).year} {...viewProps} setBlock={(start) => {
        setCursor(start);
        setView("block");
      }} />}
      {view === "block" && <BlockView start={locate(cursor).periodStart} days={locate(cursor).periodDays} {...viewProps} />}
      {view === "week" && <TimeGrid days={weekDays(getWeekStart(cursor))} {...viewProps} />}
      {view === "day" && <TimeGrid days={[cursor]} {...viewProps} />}

      <EventDialog
        draft={draft}
        onClose={() => setDraft(null)}
        onCreate={createEvent}
        onUpdate={updateEvent}
        onDelete={deleteEvent}
      />
    </div>
  );
}

/** The first day shown after stepping one year, block, week or day forward or back. */
function step(view: View, cursor: Date, direction: 1 | -1): Date {
  switch (view) {
    case "year":
      return calendarYear(locate(cursor).year + direction).start;
    case "block":
      return direction === 1 ? nextPeriod(cursor) : previousPeriod(cursor);
    case "week":
      return addDays(cursor, 7 * direction);
    case "day":
      return addDays(cursor, direction);
  }
}

function heading(view: View, cursor: Date): { title: string; subtitle: string } {
  const pos = locate(cursor);
  switch (view) {
    case "year": {
      const y = calendarYear(pos.year);
      return {
        title: String(pos.year),
        subtitle: `${formatShortDate(y.start)}, ${y.start.getFullYear()} – ${formatShortDate(addDays(y.end, -1))}, ${addDays(y.end, -1).getFullYear()}`,
      };
    }
    case "block": {
      const firstWeek = pos.week - pos.weekInBlock + 1;
      const weeks =
        pos.block === null ? `Week ${pos.week}` : `Weeks ${firstWeek}–${firstWeek + WEEKS_PER_BLOCK - 1}`;
      return {
        title: `${periodLabel(pos)} · ${pos.year}`,
        subtitle: `${weeks} · ${formatRange(pos.periodStart, pos.periodDays)}`,
      };
    }
    case "week": {
      const weekStart = getWeekStart(cursor);
      const where = pos.block === null ? "Leftover week" : `Block ${pos.block}, week ${pos.weekInBlock}`;
      return {
        title: `Week ${pos.week} · ${pos.year}`,
        subtitle: `${where} · ${formatRange(weekStart, 7)}`,
      };
    }
    case "day":
      return {
        title: cursor.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }),
        subtitle: `${pos.year} · ${periodLabel(pos)} · Week ${pos.week}`,
      };
  }
}

/** Day number, with the month added on the 1st so months stay easy to find. */
function dayLabel(day: Date): string {
  return day.getDate() === 1
    ? day.toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : String(day.getDate());
}

/* ------------------------------------------------------------------ Year */

function YearView({
  year,
  today,
  events,
  openDay,
  setBlock,
}: ViewProps & { year: number; setBlock: (start: Date) => void }) {
  const y = calendarYear(year);
  const nextStart = y.end.getFullYear();
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {y.blocks.map((start, i) => (
          <MiniPeriod
            key={i}
            label={`Block ${i + 1}`}
            start={start}
            weeks={WEEKS_PER_BLOCK}
            firstWeek={i * WEEKS_PER_BLOCK + 1}
            today={today}
            events={events}
            openDay={openDay}
            openPeriod={() => setBlock(start)}
          />
        ))}
        {y.leftover && (
          <MiniPeriod
            label="Leftover week"
            start={y.leftover}
            weeks={1}
            firstWeek={53}
            today={today}
            events={events}
            openDay={openDay}
            openPeriod={() => setBlock(y.leftover!)}
            muted
          />
        )}
      </div>
      {!y.leftover && (
        <p className="text-xs text-muted-foreground">
          No leftover week this year: {nextStart} starts right after week 52.
        </p>
      )}
    </div>
  );
}

function MiniPeriod({
  label,
  start,
  weeks,
  firstWeek,
  today,
  events,
  openDay,
  openPeriod,
  muted = false,
}: {
  label: string;
  start: Date;
  weeks: number;
  firstWeek: number;
  today: Date;
  events: Events;
  openDay: (day: Date) => void;
  openPeriod: () => void;
  muted?: boolean;
}) {
  const days = weeks * 7;
  const isCurrent = today >= start && today < addDays(start, days);
  return (
    <div
      className={cn(
        "rounded-xl border p-3",
        muted && "border-dashed bg-muted/40",
        isCurrent && "ring-2 ring-primary/30"
      )}
    >
      <button
        type="button"
        onClick={openPeriod}
        className="mb-2 flex w-full items-baseline justify-between gap-2 rounded text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="text-sm font-medium">{label}</span>
        <span className="text-[11px] text-muted-foreground">{formatRange(start, days)}</span>
      </button>
      <div className="grid grid-cols-[1.75rem_repeat(7,1fr)] gap-y-0.5 text-center text-[11px]">
        <span />
        {WEEKDAY_LABELS.map((d) => (
          <span key={d} className="text-muted-foreground">
            {d[0]}
          </span>
        ))}
        {Array.from({ length: weeks }, (_, w) => (
          <Fragment key={w}>
            <span className="self-center text-left text-[10px] text-muted-foreground">
              W{firstWeek + w}
            </span>
            {Array.from({ length: 7 }, (_, d) => {
              const day = addDays(start, w * 7 + d);
              const count = events.get(localDateKey(day))?.length ?? 0;
              const isToday = isSameDay(day, today);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => openDay(day)}
                  title={[day.toLocaleDateString(undefined, { month: "long", day: "numeric" }), count && `${count} appointment${count === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
                  className={cn(
                    "relative mx-auto flex h-7 w-full max-w-8 flex-col items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                    isToday && "bg-primary font-semibold text-primary-foreground hover:bg-primary/80",
                    day.getDate() === 1 && !isToday && "font-semibold"
                  )}
                >
                  <span className={cn("leading-none", day.getDate() === 1 && !isToday && "text-primary")}>{day.getDate()}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "absolute bottom-0.5 size-1 rounded-full",
                        isToday ? "bg-primary-foreground" : "bg-primary"
                      )}
                    />
                  )}
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- Block */

const MAX_CHIPS = 3;

function BlockView({
  start,
  days,
  today,
  events,
  openDay,
  createOn,
  edit,
}: ViewProps & { start: Date; days: number }) {
  const weeks = days / 7;
  const firstWeek = locate(start).week;
  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="grid grid-cols-[2rem_repeat(7,minmax(0,1fr))] border-b bg-muted/40 text-xs text-muted-foreground">
        <span />
        {WEEKDAY_LABELS.map((d) => (
          <span key={d} className="px-1.5 py-1.5">
            {d}
          </span>
        ))}
      </div>
      {Array.from({ length: weeks }, (_, w) => (
        <div
          key={w}
          className="grid grid-cols-[2rem_repeat(7,minmax(0,1fr))] border-b last:border-b-0"
        >
          <span className="pt-2 text-center text-[10px] text-muted-foreground">
            W{firstWeek + w}
          </span>
          {Array.from({ length: 7 }, (_, d) => {
            const day = addDays(start, w * 7 + d);
            const list = events.get(localDateKey(day)) ?? [];
            const isToday = isSameDay(day, today);
            const hidden = list.length - MAX_CHIPS;
            return (
              <div
                key={d}
                role="button"
                tabIndex={-1}
                aria-label={`Add appointment on ${formatShortDate(day)}`}
                onClick={() => createOn(day)}
                className={cn(
                  "flex min-h-24 min-w-0 cursor-pointer flex-col gap-0.5 border-l p-1 hover:bg-muted/40 sm:min-h-28",
                  d >= 5 && "bg-muted/20"
                )}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openDay(day);
                  }}
                  title="Open day"
                  className={cn(
                    "mb-0.5 self-start rounded-full px-1.5 py-0.5 text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                    isToday && "bg-primary font-semibold text-primary-foreground hover:bg-primary/80",
                    day.getDate() === 1 && "font-semibold"
                  )}
                >
                  {dayLabel(day)}
                </button>
                {list.slice(0, MAX_CHIPS).map((event) => (
                  <EventChip key={event.id} event={event} onClick={() => edit(event)} />
                ))}
                {hidden > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openDay(day);
                    }}
                    className="self-start rounded px-1 text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    +{hidden} more
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function EventChip({ event, onClick }: { event: CalendarEvent; onClick: () => void }) {
  const allDay = event.start === null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={allDay ? event.title : `${formatTime(event.start!)} ${event.title}`}
      className={cn(
        "w-full truncate rounded px-1 py-0.5 text-left text-[11px] leading-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        allDay
          ? "bg-primary text-primary-foreground hover:bg-primary/80"
          : "bg-primary/10 hover:bg-primary/20"
      )}
    >
      {!allDay && (
        <span className="mr-1 hidden text-muted-foreground sm:inline">{formatTime(event.start!)}</span>
      )}
      {event.title}
    </button>
  );
}

/* ------------------------------------------------------- Week and day grid */

const HOUR_PX = 48;
const SNAP_MINUTES = 30;

/** Hour-by-hour columns for one day (Day view) or seven (Week view). Click an empty slot to add. */
function TimeGrid({ days, today, events, openDay, createOn, edit }: ViewProps & { days: Date[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const single = days.length === 1;
  const columns = single ? "grid-cols-[3rem_minmax(0,1fr)]" : "grid-cols-[3rem_repeat(7,minmax(0,1fr))]";
  const daysKey = days.map(localDateKey).join();

  // Open scrolled to the earliest appointment shown, or to 7:00.
  useEffect(() => {
    const starts = days.flatMap((day) =>
      (events.get(localDateKey(day)) ?? []).flatMap((e) => (e.start ? [toMinutes(e.start)] : []))
    );
    const first = Math.min(7 * 60, ...starts);
    scrollRef.current?.scrollTo({ top: Math.max((first / 60) * HOUR_PX - 8, 0) });
    // Only when the shown days change, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daysKey]);

  // The red "now" line, refreshed each minute.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  function slotAt(e: MouseEvent<HTMLDivElement>): string {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const minutes = Math.floor(((y / HOUR_PX) * 60) / SNAP_MINUTES) * SNAP_MINUTES;
    return fromMinutes(Math.min(minutes, 23 * 60));
  }

  return (
    <div className="overflow-hidden rounded-xl border">
      {/* Day headers */}
      <div className={cn("grid border-b bg-muted/40", columns)}>
        <span />
        {days.map((day, i) => {
          const isToday = isSameDay(day, today);
          return (
            <button
              key={i}
              type="button"
              disabled={single}
              onClick={() => openDay(day)}
              className="flex flex-col items-center border-l py-1.5 text-xs outline-none enabled:hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="text-muted-foreground">{WEEKDAY_LABELS[(day.getDay() + 6) % 7]}</span>
              <span
                className={cn(
                  "mt-0.5 flex size-6 items-center justify-center rounded-full text-sm",
                  isToday && "bg-primary font-semibold text-primary-foreground"
                )}
              >
                {day.getDate()}
              </span>
            </button>
          );
        })}
      </div>

      {/* All-day row: click to add an all-day appointment */}
      <div className={cn("grid border-b", columns)}>
        <span className="self-center pr-1 text-right text-[10px] text-muted-foreground">all-day</span>
        {days.map((day, i) => {
          const allDay = (events.get(localDateKey(day)) ?? []).filter((e) => e.start === null);
          return (
            <div
              key={i}
              role="button"
              tabIndex={-1}
              aria-label={`Add all-day appointment on ${formatShortDate(day)}`}
              onClick={() => createOn(day, null)}
              className="flex min-h-7 min-w-0 cursor-pointer flex-col gap-0.5 border-l p-0.5 hover:bg-muted/40"
            >
              {allDay.map((event) => (
                <EventChip key={event.id} event={event} onClick={() => edit(event)} />
              ))}
            </div>
          );
        })}
      </div>

      {/* Hours */}
      <div ref={scrollRef} className="h-[60vh] min-h-80 overflow-y-auto">
        <div className={cn("relative grid", columns)} style={{ height: 24 * HOUR_PX }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, h) => (
              <span
                key={h}
                className="absolute right-1.5 -translate-y-1/2 text-[10px] text-muted-foreground"
                style={{ top: (h + 1) * HOUR_PX }}
              >
                {formatTime(fromMinutes((h + 1) * 60)).replace(":00", "")}
              </span>
            ))}
          </div>
          {days.map((day, i) => {
            const list = (events.get(localDateKey(day)) ?? []).filter((e) => e.start !== null);
            const layout = layoutTimedEvents(list);
            const isToday = isSameDay(day, today);
            return (
              <div
                key={i}
                role="button"
                tabIndex={-1}
                aria-label={`Add appointment on ${formatShortDate(day)}`}
                onClick={(e) => createOn(day, slotAt(e))}
                className="relative cursor-pointer border-l"
                style={{
                  backgroundImage:
                    "linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
                  backgroundSize: `100% ${HOUR_PX}px`,
                }}
              >
                {list.map((event) => {
                  const start = toMinutes(event.start!);
                  const end = toMinutes(event.end ?? event.start!);
                  const { column, columns: count } = layout.get(event.id) ?? { column: 0, columns: 1 };
                  const height = Math.max(((end - start) / 60) * HOUR_PX, 20);
                  return (
                    <button
                      key={event.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        edit(event);
                      }}
                      title={`${formatTime(event.start!)}–${formatTime(event.end!)} ${event.title}`}
                      className="absolute overflow-hidden rounded-md border-l-2 border-primary bg-primary/15 px-1 py-0.5 text-left text-[11px] leading-tight outline-none hover:bg-primary/25 focus-visible:ring-3 focus-visible:ring-ring/50"
                      style={{
                        top: (start / 60) * HOUR_PX + 1,
                        height: height - 2,
                        left: `calc(${(column / count) * 100}% + 1px)`,
                        width: `calc(${100 / count}% - 3px)`,
                      }}
                    >
                      <span className="block truncate font-medium">{event.title}</span>
                      {height >= 34 && (
                        <span className="block truncate text-muted-foreground">
                          {formatTime(event.start!)}–{formatTime(event.end!)}
                        </span>
                      )}
                    </button>
                  );
                })}
                {isToday && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-red-500"
                    style={{ top: (nowMinutes / 60) * HOUR_PX }}
                  >
                    <span className="absolute -top-[3px] -left-1 size-2 rounded-full bg-red-500" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
