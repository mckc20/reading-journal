import assert from "node:assert/strict";
import test from "node:test";
import { formatMediumDate } from "../src/lib/dateDisplay";
import { getHomeCommitments, getNewReadingMilestones, getPlanCards } from "../src/lib/readingCommitmentCards";
import {
  getGoalProgress, getPlanProgress, getPointPlanProgress, getStartPlanProgress, inclusiveDays, isPlanEligible, isStartPlanEligible,
  resolveGoalPeriod, validateGoalTarget, type GoalFields, type ReadingGoal, type ReadingPlan,
} from "../src/lib/readingCommitments";
import { readSupabasePages } from "../src/lib/supabasePagination";
import type { Book } from "../src/types";

type PlanBook = NonNullable<Parameters<typeof getPlanProgress>[1][number]>;
const reading: PlanBook = { id: "reading", title: "Reading", status: "Reading", current_page: 80, total_pages: 200 };
const plan = { start_date: "2026-03-26", deadline: "2026-03-29" };
const noTarget = { target_unit: null, target_value: null };

function finished(id: string, date_finished?: string, status: Book["status"] = "Finished"): PlanBook {
  return { id, title: id, date_finished, status };
}

test("Home shows unfinished current goals and open plans first in target date order", () => {
  const books: Book[] = [reading, finished("done", "2026-03-26")].map(book => ({
    ...book, authors: [], is_favorite: false, user_id: "reader", created_at: "2026-03-01",
  }));
  const currentGoal: ReadingGoal = {
    id: "active", period: "month", start_date: "2026-03-01", end_date: "2026-03-31", minimum_books: 3, stretch_books: null,
  };
  const goals = [
    { ...currentGoal, id: "met", minimum_books: 1 },
    { ...currentGoal, id: "past", start_date: "2026-02-01", end_date: "2026-02-28" },
    currentGoal,
  ];
  const duePlan: ReadingPlan = {
    ...plan, ...noTarget, id: "due", book_id: "reading", series_id: null, volume_ids: null, target_start_date: null,
  };
  const plans = [
    { ...duePlan, id: "overdue", deadline: "2026-03-26" },
    { ...duePlan, id: "done", book_id: "done", deadline: "2026-03-30" },
    { ...duePlan, id: "later", deadline: "2026-04-04" },
    duePlan,
  ];
  const cards = getHomeCommitments(goals, plans, books, [], "2026-03-29");
  assert.deepEqual(cards.map(item => item.kind === "goal" ? item.goal.id : item.plan.plan.id),
    ["due", "active", "later", "met"]);
});

test("Home keeps completions through day one for plans and day fourteen for goals", () => {
  const books: Book[] = [
    finished("last-volume", "2026-04-04"),
    finished("older-volume", "2026-04-03"),
    finished("goal-boundary", "2026-03-22"),
    finished("goal-outside", "2026-03-21"),
    { ...reading, id: "started-yesterday", date_started: "2026-04-04" },
    { ...reading, id: "started-earlier", date_started: "2026-04-03" },
  ].map(book => ({ ...book, authors: [], is_favorite: false, user_id: "reader", created_at: "2026-03-01" }));
  const goals: ReadingGoal[] = [
    { id: "met-on-boundary", period: "custom", start_date: "2026-03-22", end_date: "2026-04-30", minimum_books: 1, stretch_books: null },
    { id: "met-outside", period: "month", start_date: "2026-03-01", end_date: "2026-03-31", minimum_books: 1, stretch_books: null },
    { id: "recently-ended-and-met", period: "month", start_date: "2026-03-01", end_date: "2026-03-31", minimum_books: 2, stretch_books: null },
    { id: "upcoming", period: "month", start_date: "2026-05-01", end_date: "2026-05-31", minimum_books: 1, stretch_books: null },
  ];
  const plans: ReadingPlan[] = [
    { ...noTarget, id: "finished-yesterday", start_date: "2026-04-01", deadline: "2026-04-03", target_start_date: null,
      book_id: null, series_id: "series", volume_ids: ["older-volume", "last-volume"] },
    { ...noTarget, id: "finished-earlier", start_date: "2026-04-01", deadline: "2026-04-10", target_start_date: null,
      book_id: "older-volume", series_id: null, volume_ids: null },
    ...["started-yesterday", "started-earlier"].map((id): ReadingPlan => ({
      ...noTarget, id, start_date: "2026-04-01", deadline: null, target_start_date: "2026-04-10",
      book_id: id, series_id: null, volume_ids: null,
    })),
  ];
  const cards = getHomeCommitments(goals, plans, books, [], "2026-04-05");
  assert.deepEqual(cards.map(item => item.kind === "goal" ? item.goal.id : item.plan.plan.id),
    ["finished-yesterday", "started-yesterday", "met-on-boundary", "recently-ended-and-met"]);
});

test("celebrates only goals and plans newly completed by a reading change", () => {
  const toBook = (book: PlanBook): Book => ({
    ...book, authors: [], is_favorite: false, user_id: "reader", created_at: "2026-03-01",
  });
  const goals: ReadingGoal[] = [
    { id: "this-year", period: "year", start_date: "2026-01-01", end_date: "2026-12-31", minimum_books: 1, stretch_books: 3 },
    { id: "past-year", period: "year", start_date: "2025-01-01", end_date: "2025-12-31", minimum_books: 1, stretch_books: null },
  ];
  const plans: ReadingPlan[] = [
    { ...plan, ...noTarget, id: "finish-book", book_id: "reading", series_id: null, volume_ids: null, target_start_date: null },
    { ...plan, ...noTarget, id: "finish-series", deadline: "2026-04-01", book_id: null, series_id: "series", volume_ids: ["reading", "next"], target_start_date: null },
    { ...noTarget, start_date: plan.start_date, id: "start-book", book_id: "next", series_id: null, volume_ids: null, deadline: null, target_start_date: "2026-03-28" },
    { ...noTarget, start_date: plan.start_date, id: "start-series", book_id: null, series_id: "series", volume_ids: ["next"], deadline: null, target_start_date: "2026-03-30" },
  ];
  const next = toBook({ id: "next", title: "Next volume", status: "To Read" });
  const before = [toBook(reading), next];
  const afterFinish = [toBook({ ...reading, status: "Finished", date_finished: "2026-03-30" }), next];
  const started = [afterFinish[0], { ...next, status: "Reading" as const, date_started: "2026-03-30" }];
  const finishedSeries = [started[0], { ...started[1], status: "Finished" as const, date_finished: "2026-03-30" }];
  const series = [{ id: "series", name: "The Adventures", user_id: "reader", status: "ongoing" as const, is_favorite: false, created_at: "2026-03-01" }];
  const newMilestones = (previous: Book[], current: Book[]) =>
    getNewReadingMilestones(goals, plans, series, previous, current, "2026-03-30");
  const date = formatMediumDate(new Date(2026, 2, 30));

  assert.deepEqual(newMilestones(before, afterFinish), [
    { kind: "goal", message: "You read 1 of 1 book in 2026." },
    { kind: "plan", message: `You finished Reading on ${date}, 1 day after the deadline.` },
  ]);
  assert.deepEqual(newMilestones(afterFinish, started), [
    { kind: "plan", message: `You started Next volume on ${date}.` },
    { kind: "plan", message: `You started reading The Adventures on ${date} with Next volume.` },
  ]);
  assert.deepEqual(newMilestones(started, finishedSeries), [
    { kind: "plan", message: `You finished the selected volumes of The Adventures on ${date}, 2 days before the deadline.` },
  ]);
  const dueToday: ReadingPlan = { ...plans[0], deadline: "2026-03-30", target_start_date: null };
  assert.deepEqual(getNewReadingMilestones([], [dueToday], series, before, afterFinish, "2026-03-30"), [
    { kind: "plan", message: `You finished Reading on ${date}, right on the deadline.` },
  ]);
  assert.deepEqual(newMilestones(finishedSeries, finishedSeries), []);
});

test("resolves calendar periods and validates inclusive custom periods and targets", () => {
  assert.deepEqual(resolveGoalPeriod("month", "2024-02"), { start_date: "2024-02-01", end_date: "2024-02-29" });
  assert.equal(resolveGoalPeriod("month", "0004-02")?.end_date, "0004-02-29");
  assert.deepEqual(resolveGoalPeriod("month", "2026-02"), { start_date: "2026-02-01", end_date: "2026-02-28" });
  assert.deepEqual(resolveGoalPeriod("year", "2024"), { start_date: "2024-01-01", end_date: "2024-12-31" });
  assert.equal(resolveGoalPeriod("custom", "2024-02-01", "2024-02-28"), null);
  assert.equal(resolveGoalPeriod("custom", "2024-02-01", "2024-02-29")?.end_date, "2024-02-29");
  assert.equal(resolveGoalPeriod("custom", "2026-02-01", "2026-02-30"), null);
  assert.equal(inclusiveDays("2026-03-27", "2026-03-30"), 4);
  assert.equal(validateGoalTarget(15, 20), true);
  for (const [minimum, stretch] of [[0, null], [1.5, null], [20, 15], [20, 20], [2_147_483_648, null]] as const) {
    assert.equal(validateGoalTarget(minimum, stretch), false);
  }
});

test("counts unique in-period finishes as of today and applies both range milestones", () => {
  const goal: GoalFields = { period: "month", start_date: "2026-03-01", end_date: "2026-03-31", minimum_books: 15, stretch_books: 20 };
  const books = Array.from({ length: 21 }, (_, index) => finished(String(index), index === 20 ? goal.end_date : "2026-03-01"));
  const excluded = [
    books[0], finished("before", "2026-02-28"), finished("after", "2026-04-01"), finished("no-date"),
    finished("invalid", "2026-02-30"), finished("wish", "2026-03-01", "Wishlist"),
    finished("dnf", "2026-03-01", "DNF"),
  ];
  assert.deepEqual(getGoalProgress(goal, [...books.slice(0, 15), ...excluded], "2026-03-15"), {
    finished: 15, phase: "active", met: true, stretchReached: false,
  });
  assert.equal(getGoalProgress(goal, books, "2026-03-15").finished, 20);
  assert.equal(getGoalProgress(goal, books, "2026-03-15").stretchReached, true);
  assert.equal(getGoalProgress(goal, books, "2026-03-31").finished, 21);
  assert.equal(getGoalProgress(goal, [finished("corrected", "2026-04-01")], "2026-04-03").finished, 0);
  assert.equal(getGoalProgress(goal, [finished("corrected", "2026-03-31")], "2026-04-03").phase, "past");
  assert.equal(getGoalProgress(goal, [finished("corrected", "2026-03-31")], "2026-04-03").finished, 1);
});

test("book pace uses live page totals and the deadline day, with explicit missing-data statuses", () => {
  assert.equal(getPlanProgress(plan, [reading], "2026-03-27").pace, 40);
  const logged = { ...reading, current_page: 140 };
  assert.equal(getPlanProgress(plan, [logged], "2026-03-27").pace, 20);
  assert.equal(getPlanProgress(plan, [logged], "2026-03-28").pace, 30);
  assert.equal(getPlanProgress(plan, [logged], "2026-03-29").pace, 60);
  assert.equal(getPlanProgress(plan, [{ ...logged, current_page: 139 }], "2026-03-28").pace, 31);
  assert.equal(getPlanProgress(plan, [logged], "2026-03-30").status, "overdue");
  assert.equal(getPlanProgress(plan, [{ ...logged, total_pages: undefined }], "2026-03-29").missingPageBooks[0]?.id, logged.id);
  assert.equal(getPlanProgress(plan, [finished("done", "2026-03-29")], "2026-03-29").status, "on-time");
  assert.equal(getPlanProgress(plan, [finished("done", "2026-03-30")], "2026-03-30").status, "late");
  for (const date of [undefined, "2026-03-25", "2026-03-31"]) {
    assert.equal(getPlanProgress(plan, [finished("done", date)], "2026-03-30").status, "check-date");
  }
  assert.equal(isPlanEligible({ status: "DNF" }), true);
  assert.equal(isPlanEligible({ status: "Wishlist" }), false);
  assert.equal(isPlanEligible({ status: "Finished" }), false);
});

test("series pace and completion use only the saved selection and preserve missing slots", () => {
  const second = { ...reading, id: "two" };
  const third = { ...reading, id: "three", total_pages: 100, current_page: 10 };
  const fourth = finished("four", "2026-03-26");
  const library = new Map([second, third, fourth, { ...reading, id: "five" }].map(book => [book.id, book]));
  const ids = ["two", "three", "four"];
  const progress = (today: string) => getPlanProgress(plan, ids.map(id => library.get(id)), today);

  assert.equal(progress("2026-03-27").pace, 70);
  assert.equal(progress("2026-03-27").finishedVolumes, 1);
  library.set("two", finished("two", "2026-03-28"));
  library.set("three", { ...third, total_pages: undefined });
  assert.equal(progress("2026-03-28").pace, null);
  assert.equal(progress("2026-03-28").missingPageBooks[0]?.id, "three");
  library.set("three", finished("three", "2026-03-30"));
  assert.equal(progress("2026-03-29").status, "check-date");
  assert.equal(progress("2026-03-30").status, "late");
  library.set("three", finished("three", "2026-03-29"));
  assert.equal(progress("2026-03-30").status, "on-time");
  library.delete("three");
  assert.equal(progress("2026-03-30").status, "overdue");
  assert.deepEqual(progress("2026-03-30").unavailableSlots, [1]);
  assert.equal(progress("2026-03-30").pace, null);
});

test("start plans use the first recorded start among selected books and track the target day", () => {
  const startPlan = { start_date: "2026-03-26", target_start_date: "2026-03-29" };
  const novice = { id: "two", title: "Volume 2", status: "To Read" } as const;
  const another = { ...novice, id: "three", title: "Volume 3", status: "Up Next" } as const;
  const start = (date_started: string, book = novice) => ({ ...book, status: "Reading" as const, date_started });
  assert.equal(isStartPlanEligible(novice), true);
  assert.equal(isStartPlanEligible(another), true);
  assert.equal(isStartPlanEligible({ ...novice, current_page: 5 }), false);
  assert.equal(isStartPlanEligible({ ...novice, date_started: "2026-03-28" }), false);
  assert.equal(isStartPlanEligible({ status: "Paused" }), false);
  assert.equal(isStartPlanEligible({ status: "DNF" }), false);

  assert.equal(getStartPlanProgress(startPlan, [novice], "2026-03-27").daysUntilStart, 2);
  assert.equal(getStartPlanProgress(startPlan, [novice], "2026-03-29").status, "due");
  assert.equal(getStartPlanProgress(startPlan, [novice], "2026-03-30").status, "overdue");
  assert.equal(getStartPlanProgress(startPlan, [start("2026-03-29")], "2026-03-29").status, "on-time");
  assert.equal(getStartPlanProgress(startPlan, [start("2026-03-30")], "2026-03-30").status, "late");
  assert.equal(getStartPlanProgress(startPlan, [start("2026-03-30"), { ...another, date_started: "2026-03-28" }], "2026-03-31").status, "early");
  assert.equal(getStartPlanProgress(startPlan, [undefined, start("2026-03-28")], "2026-03-29").actualStart, "2026-03-28");
  assert.equal(getStartPlanProgress(startPlan, [undefined, another], "2026-03-29").actualStart, null);
  assert.deepEqual(getStartPlanProgress(startPlan, [start("2026-03-31"), start("2026-03-25")], "2026-03-30").invalidStartBooks.map(book => book.id), ["two", "two"]);
  assert.equal(getStartPlanProgress(startPlan, [{ ...novice, status: "Reading" }], "2026-03-29").status, "check-date");
});

test("point plan pace uses saved progress and includes today and the deadline", () => {
  const target = { target_unit: "percentage", target_value: 50 } as const;
  const book = { ...reading, total_pages: 300 };
  const progress = (current_page: Book["current_page"], today: string) =>
    getPointPlanProgress(target, { ...book, current_page }, plan.deadline, today);
  assert.deepEqual(progress(80, "2026-03-27"), {
    status: "active", issue: null, daysLeft: 3, targetPage: 150, remainingPages: 70, pace: 24,
  });
  assert.equal(progress(120, "2026-03-27").remainingPages, 30);
  assert.equal(progress(120, "2026-03-27").pace, 10);
  assert.equal(progress(120, plan.deadline).pace, 30);
  assert.equal(progress(120, "2026-03-30").status, "overdue");
  assert.equal(progress(120, "2026-03-30").pace, null);
  assert.equal(progress(150, "2026-03-30").status, "reached");
  assert.equal(progress(151, "2026-03-27").remainingPages, 0);
  assert.equal(progress(undefined, "2026-03-27").remainingPages, 150);
});

test("percentages round up and adjust to the book total while page targets stay fixed", () => {
  const percentage = { target_unit: "percentage", target_value: 50 } as const;
  const page = { target_unit: "page", target_value: 150 } as const;
  const progress = (target: Parameters<typeof getPointPlanProgress>[0], book?: PlanBook) =>
    getPointPlanProgress(target, book, plan.deadline, "2026-03-27");
  assert.equal(progress(percentage, { ...reading, total_pages: 301 }).targetPage, 151);
  assert.equal(progress(percentage, { ...reading, total_pages: 320 }).targetPage, 160);
  assert.equal(progress(page, { ...reading, total_pages: 320 }).targetPage, 150);
  for (const [result, issue] of [
    [progress(page, { ...reading, total_pages: 120 }), "out-of-range"],
    [progress(page, { ...reading, total_pages: undefined }), "missing-total"],
    [progress(page), "unavailable"],
    [progress(page, { ...reading, status: "Wishlist" }), "unavailable"],
    [progress({ ...page, target_value: 100.5 }, reading), "out-of-range"],
    [progress({ ...percentage, target_value: 101 }, reading), "out-of-range"],
  ] as const) {
    assert.equal(result.issue, issue);
    assert.equal(result.pace, null);
  }
});

test("reaching a target completes the plan without a completion date and a correction reopens it", () => {
  const point: ReadingPlan = {
    ...plan, id: "point", book_id: reading.id, series_id: null, volume_ids: null,
    target_start_date: null, target_unit: "page", target_value: 150,
  };
  const book: Book = { ...reading, authors: [], is_favorite: false, user_id: "reader", created_at: "2026-03-01" };
  const reached = { ...book, current_page: 150 };
  const today = "2026-03-27";
  const [complete] = getPlanCards([point], [reached], [], today);
  assert.equal(complete.completed, true);
  assert.equal(complete.completionDate, null);
  assert.equal(complete.finish, null);
  assert.deepEqual(getHomeCommitments([], [point], [reached], [], today), []);
  assert.deepEqual(getNewReadingMilestones([], [point], [], [book], [reached], today), []);
  const [reopened] = getPlanCards([point], [book], [], today);
  assert.equal(reopened.completed, false);
  assert.equal(reopened.point?.pace, 24);
  assert.equal(getHomeCommitments([], [point], [book], [], today).length, 1);
  assert.equal(getPlanCards([point], [book], [], "2026-03-30")[0].overdue, true);
  const [unavailable] = getPlanCards([point], [{ ...book, status: "Wishlist" }], [], today);
  assert.equal(unavailable.title, undefined);
  assert.equal(unavailable.point?.issue, "unavailable");
});

test("reads complete library counts across capped response pages", async () => {
  const books = Array.from({ length: 1251 }, (_, index) => finished(String(index), "2026-03-29"));
  const rows = await readSupabasePages(async (from, to) => ({
    data: books.slice(from, Math.min(to + 1, from + 231)),
    error: null,
  }));
  const goal: GoalFields = { period: "year", start_date: "2026-01-01", end_date: "2026-12-31", minimum_books: 1, stretch_books: null };
  assert.equal(getGoalProgress(goal, rows, "2026-03-30").finished, books.length);
  const failure = new Error("request failed");
  await assert.rejects(readSupabasePages(async from => from ? { data: null, error: failure } : { data: [books[0]], error: null }), failure);
});
