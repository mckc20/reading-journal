import { parseLocalDateOnly } from "./bookAnalytics";
import type { Book } from "../types";

export type GoalPeriod = "month" | "year" | "custom";

export interface GoalFields {
  period: GoalPeriod;
  start_date: string;
  end_date: string;
  minimum_books: number;
  stretch_books: number | null;
}

export interface ReadingGoal extends GoalFields {
  id: string;
}

export type PlanMode = "finish" | "start" | "point";

export type PointTarget = { target_unit: "page" | "percentage"; target_value: number };

export type ReadingPlanDates =
  | { deadline: string; target_start_date: null }
  | { deadline: null; target_start_date: string };

export type ReadingPlanSelection =
  | { book_id: string; series_id: null; volume_ids: null }
  | { book_id: null; series_id: string; volume_ids: string[] };

export type ReadingPlan = { id: string; start_date: string } & ReadingPlanDates & ReadingPlanSelection
  & (PointTarget | { target_unit: null; target_value: null });

type PlanBook = Pick<Book, "id" | "title" | "status" | "date_finished" | "current_page" | "total_pages">;
type StartPlanBook = Pick<Book, "id" | "title" | "status" | "date_started" | "current_page">;

function calendarDayNumber(date: Date) {
  const utc = new Date(0);
  utc.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  return utc.getTime() / 86_400_000;
}

export function inclusiveDays(start: string, end: string): number | null {
  const first = parseLocalDateOnly(start);
  const last = parseLocalDateOnly(end);
  return first && last ? calendarDayNumber(last) - calendarDayNumber(first) + 1 : null;
}

export function resolveGoalPeriod(period: GoalPeriod, start: string, end = "") {
  if (period === "custom") {
    return (inclusiveDays(start, end) ?? 0) >= 29 ? { start_date: start, end_date: end } : null;
  }
  const first = period === "year" ? `${start}-01-01` : `${start}-01`;
  const date = parseLocalDateOnly(first);
  if (!date) return null;
  if (period === "year") return { start_date: first, end_date: `${start}-12-31` };
  date.setMonth(date.getMonth() + 1, 0);
  return { start_date: first, end_date: `${start}-${date.getDate()}` };
}

export function validateGoalTarget(minimum: number, stretch: number | null) {
  const validCount = (value: number) => Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
  return validCount(minimum) && (stretch === null || (validCount(stretch) && stretch > minimum));
}

export function getGoalFinishedBooks<T extends PlanBook>(goal: GoalFields, books: readonly T[], today: string): T[] {
  const eligible = books.filter(book =>
    book.status === "Finished" && book.date_finished && parseLocalDateOnly(book.date_finished)
    && book.date_finished >= goal.start_date && book.date_finished <= goal.end_date
    && book.date_finished <= today,
  );
  return [...new Map(eligible.map(book => [book.id, book])).values()];
}

export function getGoalProgress(goal: GoalFields, books: readonly PlanBook[], today: string) {
  const finished = getGoalFinishedBooks(goal, books, today).length;
  return {
    finished,
    phase: today < goal.start_date ? "upcoming" : today > goal.end_date ? "past" : "active",
    met: finished >= goal.minimum_books,
    stretchReached: goal.stretch_books !== null && finished >= goal.stretch_books,
  } as const;
}

export function isPlanEligible(book: Pick<Book, "status">) {
  return book.status !== "Wishlist" && book.status !== "Finished";
}

export function isPointPlanEligible(book: PlanBook) {
  return isPlanEligible(book) && (book.total_pages ?? 0) > 0;
}

export function getPointPlanProgress(target: PointTarget, book: PlanBook | undefined, deadline: string, today: string) {
  const daysLeft = Math.max(0, inclusiveDays(today, deadline) ?? 0);
  const status = daysLeft ? "active" : "overdue";
  const invalid = (issue: "unavailable" | "missing-total" | "out-of-range") => ({
    status, issue, daysLeft, targetPage: null, remainingPages: null, pace: null,
  });
  if (!book || book.status === "Wishlist") return invalid("unavailable");
  const total = book.total_pages ?? 0;
  if (total <= 0) return invalid("missing-total");

  const percentage = target.target_unit === "percentage";
  const value = target.target_value;
  if (!Number.isInteger(value) || value < 1 || value > (percentage ? 100 : total)) return invalid("out-of-range");

  const targetPage = percentage ? Math.ceil(total * value / 100) : value;
  const remainingPages = Math.max(0, targetPage - (book.current_page ?? 0));
  return {
    status: remainingPages === 0 ? "reached" as const : status,
    issue: null, daysLeft, targetPage, remainingPages,
    pace: daysLeft && remainingPages ? Math.ceil(remainingPages / daysLeft) : null,
  };
}

export function isStartPlanEligible(book: Pick<StartPlanBook, "status" | "date_started" | "current_page">) {
  return (book.status === "To Read" || book.status === "Up Next") && !book.date_started && (book.current_page ?? 0) === 0;
}

export function getStartPlanProgress(
  plan: { start_date: string; target_start_date: string },
  selection: readonly (StartPlanBook | undefined)[],
  today: string,
) {
  let firstStart: string | null = null;
  const invalidStartBooks: StartPlanBook[] = [];

  for (const book of selection) {
    if (!book || book.status === "Wishlist") continue;
    const date = book.date_started;
    if (date && parseLocalDateOnly(date) && date >= plan.start_date && date <= today) {
      if (firstStart === null || date < firstStart) firstStart = date;
    } else if (!isStartPlanEligible(book)) {
      invalidStartBooks.push(book);
    }
  }

  if (firstStart) {
    const status = firstStart < plan.target_start_date ? "early" : firstStart > plan.target_start_date ? "late" : "on-time";
    return { status, actualStart: firstStart, daysUntilStart: 0, invalidStartBooks: [] } as const;
  }
  const daysUntilStart = (inclusiveDays(today, plan.target_start_date) ?? 1) - 1;
  const status = invalidStartBooks.length ? "check-date" : daysUntilStart < 0 ? "overdue" : daysUntilStart === 0 ? "due" : "upcoming";
  return { status, actualStart: null, daysUntilStart, invalidStartBooks } as const;
}

export function getPlanProgress(plan: { start_date: string; deadline: string }, selection: readonly (PlanBook | undefined)[], today: string) {
  const daysLeft = Math.max(0, inclusiveDays(today, plan.deadline) ?? 0);
  const unavailableSlots: number[] = [];
  const missingPageBooks: PlanBook[] = [];
  const invalidFinishBooks: PlanBook[] = [];
  let latestFinish: string | null = null;
  let finishedVolumes = 0;
  let remainingPages = 0;

  for (const [index, book] of selection.entries()) {
    if (!book || book.status === "Wishlist") {
      unavailableSlots.push(index);
      continue;
    }

    if (book.status === "Finished") {
      finishedVolumes += 1;
      const date = book.date_finished;
      if (!date || !parseLocalDateOnly(date) || date < plan.start_date || date > today) {
        invalidFinishBooks.push(book);
      } else if (latestFinish === null || date > latestFinish) {
        latestFinish = date;
      }
      continue;
    }

    if (!book.total_pages || book.total_pages <= 0) missingPageBooks.push(book);
    else remainingPages += Math.max(0, book.total_pages - (book.current_page ?? 0));
  }

  const details = { daysLeft, finishedVolumes, unavailableSlots, missingPageBooks, invalidFinishBooks };
  if (selection.length > 0 && finishedVolumes === selection.length) {
    if (!latestFinish || invalidFinishBooks.length) return { ...details, status: "check-date", pace: null } as const;
    return { ...details, status: latestFinish <= plan.deadline ? "on-time" : "late", pace: null, actualFinish: latestFinish } as const;
  }
  const canShowPace = daysLeft > 0 && unavailableSlots.length === 0 && missingPageBooks.length === 0;
  return { ...details, status: daysLeft ? "active" : "overdue", pace: canShowPace ? Math.ceil(remainingPages / daysLeft) : null } as const;
}
