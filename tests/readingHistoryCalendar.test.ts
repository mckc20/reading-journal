import assert from 'node:assert/strict';
import test from 'node:test';
import type { Book, BookPausePeriod } from '../src/types/index.js';
import { buildHistoryCalendar, dayKey, historyMonths, resolveHistoryMonth, resolveHistoryView } from '../src/lib/readingHistoryCalendar.js';

const today = new Date(2026, 10, 9, 12);
function book(id: string, start?: string, end?: string, status: Book['status'] = 'Finished'): Book {
  return { id, title: `Book ${id}`, authors: [], status, is_favorite: false, user_id: 'user', created_at: '2026-01-01', date_started: start, date_finished: end };
}
function pause(start: string, end?: string): BookPausePeriod {
  return { id: start, book_id: 'a', user_id: 'user', created_at: start, paused_at: start, resumed_at: end };
}
function calendar(books: Book[], month = '2026-11') { return buildHistoryCalendar(books, month, today); }

test('Monday-first layouts use only necessary rows, with blank surrounding cells', () => {
  for (const [month, weeks, offset, days] of [ ['2021-02', 4, 0, 28], ['2024-02', 5, 3, 29], ['2026-11', 6, 6, 30] ] as const) {
    const result = calendar([], month);
    assert.equal(result.weeks.length, weeks);
    const cells = result.weeks.flatMap(week => week.days);
    assert.equal(cells.filter(Boolean).length, days);
    assert.equal(cells.indexOf(`${month}-01`), offset);
  }
});
test('inclusive weekly bars retain lane, show title only once, and round actual endpoints', () => {
  const result = calendar([book('a', '2026-10-30', '2026-11-10')]);
  const parts = result.weeks.flatMap(week => week.portions);
  assert.deepEqual(parts.map(p => [p.column, p.span, p.title, p.roundedStart, p.roundedEnd]), [
    [6, 1, true, false, false], [0, 7, false, false, false], [0, 2, false, false, true],
  ]);
  assert.ok(parts.every(p => p.range.lane === 0));
  assert.equal(calendar([book('a', '2026-11-02', '2026-11-02')]).weeks[1].portions[0].span, 1);
  const next = calendar([book('a', '2026-11-30', '2027-01-02')], '2026-12');
  assert.equal(next.weeks[0].portions[0].title, true);
  assert.equal(next.weeks.at(-1)!.portions[0].roundedEnd, false);
  assert.equal(calendar([book('a', '2026-11-30', '2027-01-02')], '2027-01').weeks[0].portions[0].roundedEnd, true);
});
test('lanes are deterministic, inclusive, and reused only after the previous range ends', () => {
  const books = [book('b', '2026-11-01', '2026-11-03'), book('a', '2026-11-01', '2026-11-08'), book('c', '2026-11-03', '2026-11-04'), book('d', '2026-11-04', '2026-11-05')];
  const result = calendar(books).ranges.map(r => [r.book.id, r.lane]);
  assert.deepEqual(result, [['a', 0], ['b', 1], ['c', 2], ['d', 1]]);
  assert.deepEqual(calendar([...books].reverse()).ranges.map(r => [r.book.id, r.lane]), result);
  assert.deepEqual(calendar([book('z', '2026-11-01', '2026-11-02'), book('a', '2026-11-01', '2026-11-02')]).ranges.map(r => r.book.id), ['a', 'z']);
});
test('missing dates, statuses, malformed dates, and reversed dates follow recorded-date rules', () => {
  for (const status of ['Reading', 'Paused', 'Finished', 'DNF', 'Unread', 'Wishlist', 'Up Next'] as const) {
    assert.equal(calendar([book('a', '2026-11-02', undefined, status)]).ranges[0].end, status === 'Reading' || status === 'Paused' ? '2026-11-09' : '2026-11-02');
  }
  assert.equal(calendar([book('a', undefined, '2026-11-03')]).ranges[0].start, '2026-11-03');
  assert.equal(calendar([book('a'), book('b', '2026-02-30', 'invalid')]).ranges.length, 0);
  assert.equal(calendar([book('a', 'invalid', '2026-11-03')]).ranges[0].start, '2026-11-03');
  const reversed = calendar([book('a', '2026-11-09', '2026-11-02'), book('b', '2026-11-03', '2026-11-08')]).ranges;
  assert.deepEqual(reversed.filter(r => r.book.id === 'a').map(r => [r.start, r.end, r.lane]), [['2026-11-02', '2026-11-02', 0], ['2026-11-09', '2026-11-09', 0]]);
  assert.equal(reversed.find(r => r.book.id === 'b')!.lane, 1);
});
test('pauses merge, exclude resumption day, include open pauses through today, and ignore invalid periods', () => {
  const a = book('a', '2026-11-02', undefined, 'Paused');
  a.pause_periods = [pause('2026-11-03T12:00:00', '2026-11-05T09:00:00'), pause('2026-11-04T12:00:00', '2026-11-06T09:00:00'), pause('2026-11-08T12:00:00'), pause('bad'), pause('2026-11-01T12:00:00', ''), pause('2026-11-01T12:00:00', 'bad'), pause('2026-11-06T12:00:00', '2026-11-06T15:00:00'), pause('2026-11-07T12:00:00', '2026-11-06T15:00:00')];
  const result = calendar([a]);
  assert.deepEqual(result.ranges[0].pauses, [{ start: '2026-11-03', end: '2026-11-05' }, { start: '2026-11-08', end: '2026-11-09' }]);
  assert.deepEqual(result.weeks[1].portions[0].sections, [{ paused: false, days: 1 }, { paused: true, days: 3 }, { paused: false, days: 2 }, { paused: true, days: 1 }]);
  assert.deepEqual(result.weeks[2].portions[0].sections, [{ paused: true, days: 1 }]);
  assert.equal(calendar([book('b', '2026-11-01', undefined, 'Paused')]).ranges[0].pauses.length, 0);
  a.pause_periods = [pause('2026-10-30T12:00:00', '2026-11-04T12:00:00')];
  assert.deepEqual(calendar([a]).weeks[1].portions[0].sections[0], { paused: true, days: 2 });
});
test('navigation includes empty months, ignores creation dates, and clamps valid URL choices', () => {
  const months = historyMonths([book('a', '2025-12-31', '2026-01-01')], today);
  assert.equal(months.length, 12);
  assert.equal(months[0], '2025-12');
  assert.equal(months.at(-1), '2026-11');
  for (const value of [null, 'bad', '2026-00', '2026-13', '2026-11-03']) assert.equal(resolveHistoryMonth(value, months, today), '2026-11');
  assert.equal(resolveHistoryMonth('2020-01', months, today), '2025-12');
  assert.equal(resolveHistoryMonth('2028-01', months, today), '2026-11');
  assert.equal(resolveHistoryMonth('2026-02', months, today), '2026-02');
  assert.deepEqual(historyMonths([book('a'), book('b', '2028-01-01')], today), ['2026-11']);
  assert.equal(calendar([book('a', '2026-01-01', '2026-01-02')]).ranges.length, 0);
});
test('URL views override saved preferences with Timeline as default', () => {
  assert.equal(resolveHistoryView('timeline', 'calendar'), 'timeline');
  assert.equal(resolveHistoryView('calendar', 'timeline'), 'calendar');
  assert.equal(resolveHistoryView(null, 'calendar'), 'calendar');
  assert.equal(resolveHistoryView('invalid', null), 'timeline');
});
test('calendar day iteration survives local DST changes', () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = 'Europe/Vienna';
    for (const month of ['2026-03', '2026-10']) {
      const days = calendar([book('a', `${month}-01`, `${month}-31`)], month).weeks.flatMap(w => w.days).filter(Boolean);
      assert.equal(days.length, 31);
      assert.equal(new Set(days).size, 31);
      assert.equal(days.at(-1), `${month}-31`);
    }
    assert.equal(dayKey(new Date(2026, 2, 29, 23)), '2026-03-29');
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});
