import type { Book } from '../types/index.js';
import { parseLocalDateOnly } from './bookAnalytics.js';

export type HistoryView = 'timeline' | 'calendar';
export function dayKey(date: Date): string {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function shiftDay(key: string, amount: number): string {
  const date = parseLocalDateOnly(key)!;
  date.setDate(date.getDate() + amount);
  return dayKey(date);
}
/** Only recorded reading dates extend the month picker; creation dates and logs do not. */
export function historyMonths(books: Book[], today: Date): string[] {
  const current = dayKey(today).slice(0, 7);
  const first = books.flatMap(book => [book.date_started, book.date_finished])
    .filter((date): date is string => Boolean(parseLocalDateOnly(date)))
    .map(date => date.slice(0, 7)).filter(key => key < current).sort()[0] ?? current;
  const months: string[] = [];
  const cursor = parseLocalDateOnly(`${first}-01`)!;
  while (dayKey(cursor).slice(0, 7) <= current) {
    months.push(dayKey(cursor).slice(0, 7));
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
}
export function resolveHistoryMonth(value: string | null, months: string[], today: Date): string {
  const current = dayKey(today).slice(0, 7);
  if (!value || !parseLocalDateOnly(`${value}-01`)) return current;
  return value < months[0] ? months[0] : value > months[months.length - 1] ? months[months.length - 1] : value;
}
export function resolveHistoryView(value: string | null, saved: string | null): HistoryView {
  return value === 'calendar' || value === 'timeline' ? value : saved === 'calendar' ? 'calendar' : 'timeline';
}
interface Range {
  start: string;
  end: string;
}
export interface CalendarRange extends Range {
  key: string;
  book: Book;
  visibleStart: string;
  visibleEnd: string;
  lane: number;
  pauses: Range[];
}
export interface CalendarPortion {
  range: CalendarRange;
  column: number;
  span: number;
  title: boolean;
  roundedStart: boolean;
  roundedEnd: boolean;
  continuesNextMonth: boolean;
  sections: { paused: boolean; days: number }[];
}
function pauseRanges(book: Book, today: string): Range[] {
  const ranges = (book.pause_periods ?? []).flatMap(period => {
    const start = new Date(period.paused_at);
    const end = period.resumed_at != null ? new Date(period.resumed_at) : null;
    if (!Number.isFinite(start.getTime()) || (end && (!Number.isFinite(end.getTime()) || end < start))) return [];
    const first = dayKey(start);
    // Resumption uses the normal color, including when it occurs on the pause day.
    const last = end ? shiftDay(dayKey(end), -1) : today;
    return last < first ? [] : [{ start: first, end: last }];
  }).sort((a, b) => a.start.localeCompare(b.start));
  const merged: Range[] = [];
  for (const range of ranges) {
    const previous = merged[merged.length - 1];
    if (previous && range.start <= shiftDay(previous.end, 1)) previous.end = previous.end > range.end ? previous.end : range.end;
    else merged.push({ ...range });
  }
  return merged;
}
/** Pure month layout: normalize dates, reserve lanes, then split bars at week boundaries. */
export function buildHistoryCalendar(books: Book[], month: string, today: Date) {
  const first = `${month}-01`;
  const firstDate = parseLocalDateOnly(first)!;
  const lastDate = new Date(firstDate.getFullYear(), firstDate.getMonth() + 1, 0);
  const last = dayKey(lastDate);
  const todayKey = dayKey(today);
  const offset = (firstDate.getDay() + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: Math.ceil((offset + lastDate.getDate()) / 7) * 7 }, (_, i) =>
    i < offset || i >= offset + lastDate.getDate() ? null : shiftDay(first, i - offset));
  const ranges: CalendarRange[] = books.flatMap(book => {
    const start = parseLocalDateOnly(book.date_started) ? book.date_started! : undefined;
    const end = parseLocalDateOnly(book.date_finished) ? book.date_finished! : undefined;
    let recorded: Range[] = [];
    if (start && end) recorded = end < start ? [{ start: end, end }, { start, end: start }] : [{ start, end }];
    else if (start) recorded = [{ start, end: (book.status === 'Reading' || book.status === 'Paused') && start <= todayKey ? todayKey : start }];
    else if (end) recorded = [{ start: end, end }];
    return recorded.filter(range => range.start <= last && range.end >= first).map((range, index) => ({
      ...range, key: `${book.id}-${index}`, book, lane: 0, pauses: pauseRanges(book, todayKey),
      visibleStart: range.start < first ? first : range.start, visibleEnd: range.end > last ? last : range.end,
    }));
  }).sort((a, b) => a.visibleStart.localeCompare(b.visibleStart)
    || (Date.parse(b.end) - Date.parse(b.start)) - (Date.parse(a.end) - Date.parse(a.start))
    || a.book.id.localeCompare(b.book.id));
  const lastDayByBook = new Map<string, string>();
  for (const range of ranges) {
    const previous = lastDayByBook.get(range.book.id);
    if (!previous || previous < range.visibleEnd) lastDayByBook.set(range.book.id, range.visibleEnd);
  }
  const laneEnds: string[] = [];
  // Reversed dates are separate ranges, but reserve one lane for that book across the month.
  const bookLanes = new Map<string, number>();
  for (const range of ranges) {
    let lane = bookLanes.get(range.book.id);
    if (lane === undefined) {
      lane = laneEnds.findIndex(end => end < range.visibleStart);
      if (lane < 0) lane = laneEnds.length;
      bookLanes.set(range.book.id, lane);
      laneEnds[lane] = lastDayByBook.get(range.book.id)!;
    }
    range.lane = lane;
  }
  const weeks = Array.from({ length: cells.length / 7 }, (_, week) => {
    const days = cells.slice(week * 7, week * 7 + 7);
    const portions: CalendarPortion[] = ranges.flatMap(range => {
      const columns = days.flatMap((date, i) => date && date >= range.visibleStart && date <= range.visibleEnd ? [i] : []);
      if (!columns.length) return [];
      const start = days[columns[0]]!;
      const end = days[columns[columns.length - 1]]!;
      const sections: CalendarPortion['sections'] = [];
      for (const column of columns) {
        const paused = range.pauses.some(pause => days[column]! >= pause.start && days[column]! <= pause.end);
        const previous = sections[sections.length - 1];
        if (previous?.paused === paused) previous.days++;
        else sections.push({ paused, days: 1 });
      }
      return [{ range, column: columns[0], span: columns.length, title: start === range.visibleStart,
        roundedStart: start === range.start, roundedEnd: end === range.end,
        continuesNextMonth: end === last && range.end > last, sections }];
    });
    return { days, portions, lanes: Math.max(0, ...portions.map(portion => portion.range.lane + 1)) };
  });
  return { weeks, ranges, todayKey };
}
