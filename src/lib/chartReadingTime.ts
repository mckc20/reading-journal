import { readingPageDeltas } from "./readingPageDeltas";
import type { ReadingLog } from "../types";

interface PaceSample {
  pages: number;
  minutes: number;
}

export function estimateChartReadingTime(logs: readonly ReadingLog[]) {
  const pageDeltas = readingPageDeltas(logs);
  const pagesByLog = new Map(pageDeltas.map(({ log, pages }) => [log.id, pages]));
  const bookPace = new Map<string, PaceSample>();
  const overall: PaceSample = { pages: 0, minutes: 0 };

  for (const { log, pages } of pageDeltas) {
    const minutes = log.reading_time_minutes ?? 0;
    if (pages <= 0 || !Number.isFinite(minutes) || minutes <= 0) continue;
    const book = bookPace.get(log.book_id) ?? { pages: 0, minutes: 0 };
    book.pages += pages;
    book.minutes += minutes;
    bookPace.set(log.book_id, book);
    overall.pages += pages;
    overall.minutes += minutes;
  }

  return logs.map((log) => {
    const recordedMinutes = log.reading_time_minutes ?? 0;
    const pages = pagesByLog.get(log.id) ?? 0;
    if (Number.isFinite(recordedMinutes) && recordedMinutes > 0) {
      return { loggedAt: log.logged_at, minutes: recordedMinutes, estimated: false, untimedPages: 0 };
    }

    const pace = bookPace.get(log.book_id) ?? overall;
    const minutes = pace.pages > 0 ? pages * (pace.minutes / pace.pages) : 0;
    return { loggedAt: log.logged_at, minutes, estimated: minutes > 0, untimedPages: minutes > 0 ? 0 : pages };
  });
}
