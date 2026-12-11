import { parseLocalDateOnly } from "./bookAnalytics";
import { formatMediumDate } from "./dateDisplay";
import { getGoalFinishedBooks, getGoalProgress, getPlanProgress, getPointPlanProgress, getStartPlanProgress, inclusiveDays, type ReadingGoal, type ReadingPlan } from "./readingCommitments";
import type { Book, Series } from "../types";

const goalRangeDateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

function formatGoalRangeDate(value: string) {
  const date = parseLocalDateOnly(value);
  return date ? goalRangeDateFormat.format(date) : value;
}

export function getGoalCardData(goal: ReadingGoal, finished: number) {
  const start = parseLocalDateOnly(goal.start_date);
  const periodLabel = goal.period === "year"
    ? goal.start_date.slice(0, 4)
    : goal.period === "month" && start
      ? new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(start)
      : `${formatGoalRangeDate(goal.start_date)} to ${formatGoalRangeDate(goal.end_date)}`;
  return { periodLabel, completed: finished, target: goal.minimum_books, stretchTarget: goal.stretch_books };
}

export function getPlanCards(plans: readonly ReadingPlan[], books: readonly Book[], series: readonly Series[], today: string) {
  const bookById = new Map(books.map(book => [book.id, book]));
  const seriesById = new Map(series.map(item => [item.id, item]));
  return plans.map(plan => {
    const selection = (plan.book_id !== null ? [plan.book_id] : plan.volume_ids).map(id => bookById.get(id));
    const seriesRecord = plan.series_id !== null ? seriesById.get(plan.series_id) : undefined;
    const point = plan.target_unit && plan.deadline !== null ? getPointPlanProgress(plan, selection[0], plan.deadline, today) : null;
    const book = point?.issue === "unavailable" ? undefined : selection[0];
    const title = plan.book_id !== null ? book?.title : seriesRecord?.name;
    const cover = plan.book_id !== null ? book?.cover_url : seriesRecord?.cover_url ?? selection.find(book => book?.cover_url)?.cover_url;
    const finish = plan.deadline !== null && !point ? getPlanProgress(plan, selection, today) : null;
    const start = plan.target_start_date !== null ? getStartPlanProgress(plan, selection, today) : null;
    const date = plan.deadline ?? plan.target_start_date;
    const completionDate = start?.actualStart ?? (finish?.status === "on-time" || finish?.status === "late" ? finish.actualFinish : null);
    return {
      plan, selection, title, cover, finish, start, point,
      date,
      past: date < today,
      completed: completionDate !== null || point?.status === "reached",
      completionDate,
      overdue: start?.status === "overdue" || finish?.status === "overdue" || point?.status === "overdue",
    };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

export function formatPointPlanPace({ remainingPages, pace }: ReturnType<typeof getPointPlanProgress>) {
  if (remainingPages === null) return undefined;
  const remaining = `${remainingPages} ${remainingPages === 1 ? "page" : "pages"} remaining`;
  return pace === null ? remaining : `${remaining} · ${pace} ${pace === 1 ? "page" : "pages"}/day`;
}

function completedWithin(date: string, today: string, daysAfterCompletion: number) {
  const days = inclusiveDays(date, today);
  return days !== null && days >= 1 && days <= daysAfterCompletion + 1;
}

export function getHomeCommitments(goals: readonly ReadingGoal[], plans: readonly ReadingPlan[], books: readonly Book[], series: readonly Series[], today: string) {
  const goalCards = goals.map(goal => ({ kind: "goal" as const, goal, progress: getGoalProgress(goal, books, today) }));
  const planCards = getPlanCards(plans, books, series, today).map(plan => ({ kind: "plan" as const, plan }));
  const inProgress = [
    ...goalCards.filter(({ progress }) => progress.phase === "active" && !progress.met),
    ...planCards.filter(({ plan }) => !plan.completed && plan.date >= today),
  ];
  const targetDate = (item: typeof inProgress[number]) => item.kind === "goal" ? item.goal.end_date : item.plan.date;
  const recent = [
    ...goalCards.flatMap(item => {
      if (!item.progress.met) return [];
      const finishDates = getGoalFinishedBooks(item.goal, books, today)
        .flatMap(book => book.date_finished ? [book.date_finished] : []).sort();
      const completionDate = finishDates[item.goal.minimum_books - 1];
      return completionDate && completedWithin(completionDate, today, 14) ? [{ item, completionDate }] : [];
    }),
    ...planCards.flatMap(item => {
      const { completionDate } = item.plan;
      return completionDate && completedWithin(completionDate, today, 1) ? [{ item, completionDate }] : [];
    }),
  ];
  return [
    ...inProgress.sort((a, b) => targetDate(a).localeCompare(targetDate(b))),
    ...recent.sort((a, b) => b.completionDate.localeCompare(a.completionDate)).map(({ item }) => item),
  ];
}

export type ReadingMilestone = { kind: "goal" | "plan"; message: string };

function describePlanCompletion(card: ReturnType<typeof getPlanCards>[number]): string | null {
  const { start, finish, title, selection, plan } = card;
  const isSeries = plan.series_id !== null;
  if (start?.actualStart) {
    const date = formatMilestoneDate(start.actualStart);
    if (!isSeries) return `You started ${title ?? "the book"} on ${date}.`;
    const volume = selection.find(book => book?.status !== "Wishlist" && book?.date_started === start.actualStart);
    return `You started reading ${title ?? "the series"} on ${date}${volume ? ` with ${volume.title}` : ""}.`;
  }
  if (finish?.status !== "on-time" && finish?.status !== "late") return null;

  const date = formatMilestoneDate(finish.actualFinish);
  const subject = isSeries
    ? `the selected ${selection.length === 1 ? "volume" : "volumes"}${title ? ` of ${title}` : ""}`
    : title ?? "the book";
  const days = inclusiveDays(finish.actualFinish, card.date);
  if (days === null) return `You finished ${subject} on ${date}.`;
  if (days === 1) return `You finished ${subject} on ${date}, right on the deadline.`;
  const offset = Math.abs(days - 1);
  return `You finished ${subject} on ${date}, ${offset} ${offset === 1 ? "day" : "days"} ${days > 1 ? "before" : "after"} the deadline.`;
}

function formatMilestoneDate(value: string) {
  const date = parseLocalDateOnly(value);
  return date ? formatMediumDate(date) : value;
}

export function getNewReadingMilestones(
  goals: readonly ReadingGoal[], plans: readonly ReadingPlan[], series: readonly Series[],
  previousBooks: readonly Book[], books: readonly Book[], today: string,
): ReadingMilestone[] {
  const completedPlans = new Set(getPlanCards(plans, previousBooks, series, today)
    .filter(card => card.completed).map(card => card.plan.id));
  const milestones: ReadingMilestone[] = [];
  for (const goal of goals) {
    const progress = getGoalProgress(goal, books, today);
    if (!progress.met || getGoalProgress(goal, previousBooks, today).met) continue;
    const { periodLabel, target } = getGoalCardData(goal, progress.finished);
    const unit = progress.finished === 1 && target === 1 ? "book" : "books";
    const period = goal.period === "custom" ? `from ${periodLabel}` : `in ${periodLabel}`;
    milestones.push({ kind: "goal", message: `You read ${progress.finished} of ${target} ${unit} ${period}.` });
  }
  for (const card of getPlanCards(plans, books, series, today)) {
    if (!card.completed || completedPlans.has(card.plan.id)) continue;
    const message = describePlanCompletion(card);
    if (message) milestones.push({ kind: "plan", message });
  }
  return milestones;
}
