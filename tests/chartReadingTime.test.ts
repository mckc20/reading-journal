import assert from "node:assert/strict";
import test from "node:test";
import { estimateChartReadingTime } from "../src/lib/chartReadingTime";
import type { ReadingLog } from "../src/types";

function log(id: string, bookId: string, pages: number, minutes?: number): ReadingLog {
  return {
    id,
    book_id: bookId,
    user_id: "reader",
    logged_at: `2026-12-${id}T12:00:00Z`,
    starting_page: 0,
    current_page: pages,
    reading_time_minutes: minutes,
  };
}

test("chart estimates use the book's pace before the overall timed pace", () => {
  const readingTime = estimateChartReadingTime([
    log("01", "slow", 10, 20),
    log("02", "fast", 50, 10),
    log("03", "slow", 20),
    log("04", "untimed-book", 30),
  ]);

  assert.deepEqual(readingTime.map(({ minutes, estimated }) => [minutes, estimated]), [
    [20, false], [10, false], [40, true], [15, true],
  ]);
});

test("chart estimates preserve timed entries and flag pages when there is no usable pace", () => {
  const [timed, untimed] = estimateChartReadingTime([
    log("01", "book", 0, 15),
    log("02", "book", 25),
  ]);

  assert.equal(timed.minutes, 15);
  assert.equal(untimed.minutes, 0);
  assert.equal(untimed.untimedPages, 25);
});
