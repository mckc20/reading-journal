import { supabase } from "@/lib/supabase";
import { readSupabasePages } from "./supabasePagination";
import type { GoalFields, PointTarget, ReadingGoal, ReadingPlan, ReadingPlanDates, ReadingPlanSelection } from "./readingCommitments";

const goalFields = "id,period,start_date,end_date,minimum_books,stretch_books";
const planFields = "id,book_id,series_id,volume_ids,start_date,deadline,target_start_date,target_unit,target_value";
export const readingCommitmentsChanged = "reading-commitments-changed";

export function fetchReadingPlans(userId: string, signal: AbortSignal, subject?: { kind: "book" | "series"; id: string }) {
  return readSupabasePages<ReadingPlan>((from, to) => {
    const query = supabase.from("reading_plans").select(planFields).eq("user_id", userId);
    if (subject) query.eq(subject.kind === "book" ? "book_id" : "series_id", subject.id);
    return query.order("id").range(from, to).abortSignal(signal).returns<ReadingPlan[]>();
  });
}

export async function fetchReadingCommitments(userId: string, signal: AbortSignal) {
  const [goals, plans] = await Promise.all([
    readSupabasePages<ReadingGoal>((from, to) => supabase.from("reading_goals").select(goalFields)
      .eq("user_id", userId).order("id").range(from, to).abortSignal(signal).returns<ReadingGoal[]>()),
    fetchReadingPlans(userId, signal),
  ]);
  return { goals, plans };
}

export async function saveReadingGoal(fields: GoalFields, id?: string) {
  const table = supabase.from("reading_goals");
  const query = id ? table.update(fields).eq("id", id) : table.insert(fields);
  const { error } = await query.select("id").single();
  if (error) throw error;
  notifyReadingCommitmentsChanged();
}

export async function createReadingPlan(dates: ReadingPlanDates, selection: ReadingPlanSelection, target?: PointTarget) {
  const fields = { ...dates, ...selection, ...target, reader_zone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  const { error } = await supabase.from("reading_plans").insert(fields).select("id").single();
  if (error) throw error;
  notifyReadingCommitmentsChanged();
}

export async function updateReadingPlan(id: string, dates: ReadingPlanDates, changes?: {
  volumeIds?: readonly string[];
  target?: PointTarget;
}) {
  const dateField = dates.deadline === null ? { target_start_date: dates.target_start_date } : { deadline: dates.deadline };
  const fields = {
    ...dateField,
    ...(changes?.volumeIds && { volume_ids: changes.volumeIds }),
    ...changes?.target,
    reader_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  const { error } = await supabase.from("reading_plans").update(fields).eq("id", id).select("id").single();
  if (error) throw error;
  notifyReadingCommitmentsChanged();
}

export async function deleteReadingCommitment(kind: "goal" | "plan", id: string) {
  const { error } = await supabase.from(kind === "goal" ? "reading_goals" : "reading_plans").delete().eq("id", id);
  if (error) throw error;
  notifyReadingCommitmentsChanged();
}

export function notifyReadingCommitmentsChanged() {
  window.dispatchEvent(new Event(readingCommitmentsChanged));
}
