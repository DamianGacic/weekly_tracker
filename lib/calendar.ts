import type { CalendarEvent } from "@/lib/store/types";
import { localDateKey } from "@/lib/week";

/*
 * The Calendar section's year doesn't use months. A year starts on its first
 * Monday and is made of 13 blocks of exactly 4 weeks (52 weeks, 364 days).
 * The next year starts on its own first Monday, which is usually the day right
 * after week 52. Every five or six years it's a week later instead (when
 * January 1 is a Monday, or a Tuesday in a leap year): that week in between
 * belongs to no block and is shown as the year's leftover week.
 */

export const WEEKS_PER_BLOCK = 4;
export const BLOCKS_PER_YEAR = 13;
const DAYS_PER_BLOCK = WEEKS_PER_BLOCK * 7;

/** A copy of `date` moved by `days` calendar days, at local midnight. */
export function addDays(date: Date, days: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

/** Local midnight of `date`. */
export function startOfDay(date: Date): Date {
  return addDays(date, 0);
}

/** Whole calendar days from `a` to `b`; rounded so a DST change can't knock it off by one. */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86_400_000);
}

/** The first Monday of `year`, at local midnight. */
export function firstMonday(year: number): Date {
  const jan1 = new Date(year, 0, 1);
  const offset = (8 - jan1.getDay()) % 7; // Sunday=0 → 1, Monday=1 → 0, Tuesday=2 → 6, …
  return new Date(year, 0, 1 + offset);
}

export type CalendarYear = {
  year: number;
  /** Monday of week 1. */
  start: Date;
  /** Monday of each block's first week, block 1 first. */
  blocks: Date[];
  /** Monday of the leftover week after week 52, or null when the next year starts right after it. */
  leftover: Date | null;
  /** First Monday of the next year. */
  end: Date;
};

export function calendarYear(year: number): CalendarYear {
  const start = firstMonday(year);
  const end = firstMonday(year + 1);
  const blocks = Array.from({ length: BLOCKS_PER_YEAR }, (_, i) => addDays(start, i * DAYS_PER_BLOCK));
  const afterBlocks = addDays(start, BLOCKS_PER_YEAR * DAYS_PER_BLOCK);
  return { year, start, blocks, leftover: daysBetween(afterBlocks, end) > 0 ? afterBlocks : null, end };
}

/** The calendar year `date` falls in: the one whose first Monday is on or before it. */
export function calendarYearOf(date: Date): number {
  const y = date.getFullYear();
  return startOfDay(date) < firstMonday(y) ? y - 1 : y;
}

/**
 * Where `date` falls. `block` is 1–13, or null in the leftover week. `week` is
 * the week of the year, 1–52 (53 for the leftover week), and `weekInBlock` 1–4.
 */
export type CalendarPosition = {
  year: number;
  block: number | null;
  week: number;
  weekInBlock: number;
  /** Monday of the block, or of the leftover week. */
  periodStart: Date;
  /** Days in the block (28) or the leftover week (7). */
  periodDays: number;
};

export function locate(date: Date): CalendarPosition {
  const year = calendarYearOf(date);
  const start = firstMonday(year);
  const dayIndex = daysBetween(start, date);
  const weekIndex = Math.floor(dayIndex / 7);
  if (weekIndex >= BLOCKS_PER_YEAR * WEEKS_PER_BLOCK) {
    return {
      year,
      block: null,
      week: weekIndex + 1,
      weekInBlock: 1,
      periodStart: addDays(start, weekIndex * 7),
      periodDays: 7,
    };
  }
  const blockIndex = Math.floor(weekIndex / WEEKS_PER_BLOCK);
  return {
    year,
    block: blockIndex + 1,
    week: weekIndex + 1,
    weekInBlock: (weekIndex % WEEKS_PER_BLOCK) + 1,
    periodStart: addDays(start, blockIndex * DAYS_PER_BLOCK),
    periodDays: DAYS_PER_BLOCK,
  };
}

/** First day of the block (or leftover week) after the one `date` is in. */
export function nextPeriod(date: Date): Date {
  const { periodStart, periodDays } = locate(date);
  return addDays(periodStart, periodDays);
}

/** First day of the block (or leftover week) before the one `date` is in. */
export function previousPeriod(date: Date): Date {
  return locate(addDays(locate(date).periodStart, -1)).periodStart;
}

export function periodLabel(pos: CalendarPosition): string {
  return pos.block === null ? "Leftover week" : `Block ${pos.block}`;
}

export function formatShortDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** "Dec 7 – Jan 3" for `days` days starting `start`. */
export function formatRange(start: Date, days: number): string {
  return `${formatShortDate(start)} – ${formatShortDate(addDays(start, days - 1))}`;
}

export function isSameDay(a: Date, b: Date): boolean {
  return localDateKey(a) === localDateKey(b);
}

/** "HH:MM" → minutes after midnight. */
export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Minutes after midnight → "HH:MM", clamped to the day. */
export function fromMinutes(minutes: number): string {
  const clamped = Math.min(Math.max(Math.round(minutes), 0), 24 * 60 - 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`;
}

/** "09:30" in the viewer's locale, e.g. "9:30 AM" or "09:30". */
export function formatTime(time: string): string {
  const d = new Date(2000, 0, 1);
  d.setMinutes(toMinutes(time));
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** All-day events first, then by start time, then by title. */
export function compareEvents(a: CalendarEvent, b: CalendarEvent): number {
  if (a.start === null || b.start === null) {
    if (a.start !== b.start) return a.start === null ? -1 : 1;
  } else if (a.start !== b.start) {
    return a.start < b.start ? -1 : 1;
  }
  return a.title.localeCompare(b.title);
}

/** Events grouped by their "YYYY-MM-DD" day, each day's list sorted by `compareEvents`. */
export function eventsByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const list = map.get(event.day);
    if (list) list.push(event);
    else map.set(event.day, [event]);
  }
  for (const list of map.values()) list.sort(compareEvents);
  return map;
}

/**
 * Side-by-side placement for one day's timed events: events that overlap share
 * the width, each in its own column. Returns, per event id, its column and how
 * many columns its group of overlapping events has.
 */
export function layoutTimedEvents(
  events: CalendarEvent[]
): Map<string, { column: number; columns: number }> {
  const timed = events
    .filter((e) => e.start !== null)
    .map((e) => {
      const start = toMinutes(e.start!);
      return { id: e.id, start, end: Math.max(toMinutes(e.end ?? e.start!), start + 15) };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const result = new Map<string, { column: number; columns: number }>();
  let group: { id: string; column: number }[] = [];
  let columnEnds: number[] = [];
  let groupEnd = -1;

  const closeGroup = () => {
    for (const { id, column } of group) result.set(id, { column, columns: columnEnds.length });
    group = [];
    columnEnds = [];
  };

  for (const event of timed) {
    if (event.start >= groupEnd) closeGroup();
    let column = columnEnds.findIndex((end) => end <= event.start);
    if (column === -1) column = columnEnds.push(event.end) - 1;
    else columnEnds[column] = event.end;
    group.push({ id: event.id, column });
    groupEnd = Math.max(groupEnd, event.end);
  }
  closeGroup();
  return result;
}
