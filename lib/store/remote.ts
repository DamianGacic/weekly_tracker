import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/types";
import type {
  CalendarEventInput,
  DataStore,
  Goal,
  Goals,
  HabitCheck,
  HabitInput,
  ItemInput,
  Lift,
  LiftInput,
  Movement,
  MovementInput,
  RawMacroInput,
} from "@/lib/store/types";
import { NO_GOALS } from "@/lib/goals";
import { goalsFromJson } from "@/lib/lifts";
import { selectAll } from "@/lib/supabase/selectAll";

const ITEM_COLUMNS = "id, name, protein, carbs, fat, calories, staple, created_at";
const LOG_COLUMNS = "id, item_id, consumed_at, amount";
const RAW_MACRO_COLUMNS = "id, protein, carbs, fat, calories, consumed_at";
const GOAL_COLUMNS =
  "protein_value, protein_anchor_week, protein_step, protein_step_mode, protein_min_value, protein_min_anchor_week, protein_min_step, protein_min_step_mode, calories_value, calories_anchor_week, calories_step, calories_step_mode";
/** The goals columns before the protein minimum (migration 0011) was added. */
const GOAL_COLUMNS_WITHOUT_MIN =
  "protein_value, protein_anchor_week, protein_step, protein_step_mode, calories_value, calories_anchor_week, calories_step, calories_step_mode";

/**
 * True for the error Supabase gives when a query names a column the table
 * doesn't have, i.e. migration 0011 hasn't been run on this project yet.
 */
function isMissingColumn(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "42703" || code === "PGRST204";
}
const MOVEMENT_COLUMNS =
  "id, name, kind, default_amount, goal_value, goal_anchor_week, goal_step, goal_step_mode, created_at";
const MOVEMENT_LOG_COLUMNS = "id, movement_id, amount, logged_at";
const LIFT_COLUMNS = "id, name, goal, created_at";
const LIFT_SET_COLUMNS = "id, lift_id, weight, reps, logged_at";
const HABIT_COLUMNS = "id, name, goal_days, includes, created_at";
const HABIT_CHECK_COLUMNS = "habit_id, day, auto";
const EVENT_COLUMNS = "id, title, day, start, end, notes, created_at";

// Every list below is read through `selectAll`: a plain select returns at most
// 1000 rows and quietly drops the rest. Each is ordered by something unique,
// which paging needs, and the order the pages already expected is kept.

type GoalsRow = Database["public"]["Tables"]["goals"]["Row"];
type MovementRow = Database["public"]["Tables"]["movements"]["Row"];
type LiftRow = Database["public"]["Tables"]["lifts"]["Row"];

function liftFromRow(row: Omit<LiftRow, "user_id">): Lift {
  return { id: row.id, name: row.name, goals: goalsFromJson(row.goal), created_at: row.created_at };
}

function liftColumns(input: LiftInput) {
  return { name: input.name, goal: input.goals };
}

function toGoal(
  value: number | null,
  anchorWeek: string | null,
  step: number,
  stepMode: Goal["stepMode"]
): Goal | null {
  return value === null || anchorWeek === null ? null : { value, anchorWeek, step, stepMode };
}

function movementFromRow(row: Omit<MovementRow, "user_id">): Movement {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    default_amount: row.default_amount,
    goal: toGoal(row.goal_value, row.goal_anchor_week, row.goal_step, row.goal_step_mode),
    created_at: row.created_at,
  };
}

function movementColumns(input: MovementInput) {
  return {
    name: input.name,
    kind: input.kind,
    default_amount: input.default_amount,
    goal_value: input.goal?.value ?? null,
    goal_anchor_week: input.goal?.anchorWeek ?? null,
    goal_step: input.goal?.step ?? 0,
    goal_step_mode: input.goal?.stepMode ?? "flat",
  };
}

type GoalColumns = Omit<GoalsRow, "user_id" | "updated_at">;
type GoalColumnsWithoutMin = Omit<GoalColumns, `protein_min_${string}`>;

function goalsFromRow(row: GoalColumns | GoalColumnsWithoutMin): Goals {
  return {
    protein: toGoal(row.protein_value, row.protein_anchor_week, row.protein_step, row.protein_step_mode),
    proteinMin:
      "protein_min_value" in row
        ? toGoal(
            row.protein_min_value,
            row.protein_min_anchor_week,
            row.protein_min_step,
            row.protein_min_step_mode
          )
        : null,
    calories: toGoal(
      row.calories_value,
      row.calories_anchor_week,
      row.calories_step,
      row.calories_step_mode
    ),
  };
}

export const remoteStore: DataStore = {
  async listItems() {
    const supabase = createClient();
    return selectAll((from, to) =>
      supabase.from("items").select(ITEM_COLUMNS).order("name").order("id").range(from, to)
    );
  },
  async listLogs() {
    const supabase = createClient();
    return selectAll((from, to) =>
      supabase.from("logs").select(LOG_COLUMNS).order("consumed_at").order("id").range(from, to)
    );
  },
  async createItem(input: ItemInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("items")
      .insert(input)
      .select(ITEM_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not create item.");
    return data;
  },
  async updateItem(itemId: string, input: ItemInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("items")
      .update(input)
      .eq("id", itemId)
      .select(ITEM_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not update item.");
    return data;
  },
  async setItemStaple(itemId: string, staple: boolean) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("items")
      .update({ staple })
      .eq("id", itemId)
      .select(ITEM_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not update item.");
    return data;
  },
  async logItem(itemId: string, consumedAt?: string, amount = 1) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("logs")
      .insert(
        consumedAt
          ? { item_id: itemId, consumed_at: consumedAt, amount }
          : { item_id: itemId, amount }
      )
      .select(LOG_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not log item.");
    return data;
  },
  async deleteLog(logId: string) {
    const supabase = createClient();
    const { error } = await supabase.from("logs").delete().eq("id", logId);
    if (error) throw error;
  },
  async listRawMacros() {
    const supabase = createClient();
    return selectAll((from, to) =>
      supabase
        .from("raw_macros")
        .select(RAW_MACRO_COLUMNS)
        .order("consumed_at")
        .order("id")
        .range(from, to)
    );
  },
  async addRawMacros(input: RawMacroInput, consumedAt?: string) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("raw_macros")
      .insert({ ...input, consumed_at: consumedAt })
      .select(RAW_MACRO_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not add raw macros.");
    return data;
  },
  async deleteRawMacros(entryId: string) {
    const supabase = createClient();
    const { error } = await supabase.from("raw_macros").delete().eq("id", entryId);
    if (error) throw error;
  },
  async getGoals() {
    const supabase = createClient();
    const { data, error } = await supabase.from("goals").select(GOAL_COLUMNS).maybeSingle();
    if (error && isMissingColumn(error)) {
      // Migration 0011 not run yet: read the other goals, with no protein minimum.
      const fallback = await supabase.from("goals").select(GOAL_COLUMNS_WITHOUT_MIN).maybeSingle();
      if (fallback.error) throw fallback.error;
      return fallback.data ? goalsFromRow(fallback.data) : NO_GOALS;
    }
    if (error) throw error;
    return data ? goalsFromRow(data) : NO_GOALS;
  },
  async saveGoals(goals: Goals) {
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw new Error("Not signed in.");
    const row = {
      user_id: session.user.id,
      protein_value: goals.protein?.value ?? null,
      protein_anchor_week: goals.protein?.anchorWeek ?? null,
      protein_step: goals.protein?.step ?? 0,
      protein_step_mode: goals.protein?.stepMode ?? "flat",
      calories_value: goals.calories?.value ?? null,
      calories_anchor_week: goals.calories?.anchorWeek ?? null,
      calories_step: goals.calories?.step ?? 0,
      calories_step_mode: goals.calories?.stepMode ?? "flat",
      updated_at: new Date().toISOString(),
    } as const;
    const { data, error } = await supabase
      .from("goals")
      .upsert({
        ...row,
        protein_min_value: goals.proteinMin?.value ?? null,
        protein_min_anchor_week: goals.proteinMin?.anchorWeek ?? null,
        protein_min_step: goals.proteinMin?.step ?? 0,
        protein_min_step_mode: goals.proteinMin?.stepMode ?? "flat",
      })
      .select(GOAL_COLUMNS)
      .single();
    if (error && isMissingColumn(error)) {
      if (goals.proteinMin) {
        throw new Error(
          "The protein minimum can't be saved until supabase/migrations/0011_protein_min.sql has been run in Supabase."
        );
      }
      const fallback = await supabase
        .from("goals")
        .upsert(row)
        .select(GOAL_COLUMNS_WITHOUT_MIN)
        .single();
      if (fallback.error || !fallback.data) throw fallback.error ?? new Error("Could not save goals.");
      return goalsFromRow(fallback.data);
    }
    if (error || !data) throw error ?? new Error("Could not save goals.");
    return goalsFromRow(data);
  },
  async listWeekNotes() {
    const supabase = createClient();
    const rows = await selectAll((from, to) =>
      supabase.from("week_notes").select("week_start, note").order("week_start").range(from, to)
    );
    return Object.fromEntries(rows.map((row) => [row.week_start, row.note]));
  },
  async saveWeekNote(weekKey: string, note: string) {
    const supabase = createClient();
    if (note.trim() === "") {
      const { error } = await supabase.from("week_notes").delete().eq("week_start", weekKey);
      if (error) throw error;
      return;
    }
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw new Error("Not signed in.");
    const { error } = await supabase.from("week_notes").upsert({
      user_id: session.user.id,
      week_start: weekKey,
      note,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  },
  async listMovements() {
    const supabase = createClient();
    const rows = await selectAll((from, to) =>
      supabase.from("movements").select(MOVEMENT_COLUMNS).order("name").order("id").range(from, to)
    );
    return rows.map(movementFromRow);
  },
  async createMovement(input: MovementInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("movements")
      .insert(movementColumns(input))
      .select(MOVEMENT_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not create move.");
    return movementFromRow(data);
  },
  async updateMovement(movementId: string, input: MovementInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("movements")
      .update(movementColumns(input))
      .eq("id", movementId)
      .select(MOVEMENT_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not update move.");
    return movementFromRow(data);
  },
  async listMovementLogs() {
    const supabase = createClient();
    return selectAll((from, to) =>
      supabase
        .from("movement_logs")
        .select(MOVEMENT_LOG_COLUMNS)
        .order("logged_at")
        .order("id")
        .range(from, to)
    );
  },
  async logMovement(movementId: string, amount: number, loggedAt?: string) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("movement_logs")
      .insert(
        loggedAt
          ? { movement_id: movementId, amount, logged_at: loggedAt }
          : { movement_id: movementId, amount }
      )
      .select(MOVEMENT_LOG_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not log move.");
    return data;
  },
  async deleteMovementLog(logId: string) {
    const supabase = createClient();
    const { error } = await supabase.from("movement_logs").delete().eq("id", logId);
    if (error) throw error;
  },
  async listLifts() {
    const supabase = createClient();
    const rows = await selectAll((from, to) =>
      supabase.from("lifts").select(LIFT_COLUMNS).order("name").order("id").range(from, to)
    );
    return rows.map(liftFromRow);
  },
  async createLift(input: LiftInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("lifts")
      .insert(liftColumns(input))
      .select(LIFT_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not create lift.");
    return liftFromRow(data);
  },
  async updateLift(liftId: string, input: LiftInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("lifts")
      .update(liftColumns(input))
      .eq("id", liftId)
      .select(LIFT_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not update lift.");
    return liftFromRow(data);
  },
  async listLiftSets() {
    const supabase = createClient();
    return selectAll((from, to) =>
      supabase
        .from("lift_sets")
        .select(LIFT_SET_COLUMNS)
        .order("logged_at")
        .order("id")
        .range(from, to)
    );
  },
  async logLiftSets(liftId, { weight, reps }, count, loggedAt) {
    const supabase = createClient();
    const row = loggedAt
      ? { lift_id: liftId, weight, reps, logged_at: loggedAt }
      : { lift_id: liftId, weight, reps };
    const { data, error } = await supabase
      .from("lift_sets")
      .insert(Array.from({ length: count }, () => row))
      .select(LIFT_SET_COLUMNS);
    if (error || !data) throw error ?? new Error("Could not log sets.");
    return data;
  },
  async deleteLiftSet(setId: string) {
    const supabase = createClient();
    const { error } = await supabase.from("lift_sets").delete().eq("id", setId);
    if (error) throw error;
  },
  async listHabits() {
    const supabase = createClient();
    return selectAll((from, to) =>
      supabase.from("habits").select(HABIT_COLUMNS).order("name").order("id").range(from, to)
    );
  },
  async createHabit(input: HabitInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("habits")
      .insert(input)
      .select(HABIT_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not create habit.");
    return data;
  },
  async updateHabit(habitId: string, input: HabitInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("habits")
      .update(input)
      .eq("id", habitId)
      .select(HABIT_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not update habit.");
    return data;
  },
  async listHabitChecks() {
    const supabase = createClient();
    return selectAll((from, to) =>
      supabase
        .from("habit_checks")
        .select(HABIT_CHECK_COLUMNS)
        .order("day")
        .order("habit_id")
        .range(from, to)
    );
  },
  async addHabitChecks(checks: HabitCheck[]) {
    if (checks.length === 0) return;
    const supabase = createClient();
    // A check that already exists (e.g. made on another device) is left as it is.
    const { error } = await supabase
      .from("habit_checks")
      .upsert(checks, { onConflict: "habit_id,day", ignoreDuplicates: true });
    if (error) throw error;
  },
  async removeHabitChecks(day: string, habitIds: string[]) {
    if (habitIds.length === 0) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("habit_checks")
      .delete()
      .eq("day", day)
      .in("habit_id", habitIds);
    if (error) throw error;
  },
  async listEvents() {
    const supabase = createClient();
    return selectAll((from, to) =>
      supabase.from("events").select(EVENT_COLUMNS).order("day").order("id").range(from, to)
    );
  },
  async createEvent(input: CalendarEventInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("events")
      .insert(input)
      .select(EVENT_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not save appointment.");
    return data;
  },
  async updateEvent(eventId: string, input: CalendarEventInput) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("events")
      .update(input)
      .eq("id", eventId)
      .select(EVENT_COLUMNS)
      .single();
    if (error || !data) throw error ?? new Error("Could not save appointment.");
    return data;
  },
  async deleteEvent(eventId: string) {
    const supabase = createClient();
    const { error } = await supabase.from("events").delete().eq("id", eventId);
    if (error) throw error;
  },
};
