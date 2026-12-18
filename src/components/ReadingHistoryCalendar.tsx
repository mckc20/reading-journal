import { useMemo, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Popover } from 'radix-ui';
import { ArrowRight, BookOpen, Star } from 'lucide-react';
import type { Book } from '@/types';
import { buildHistoryCalendar, type CalendarRange, type CalendarPortion } from '@/lib/readingHistoryCalendar';
import { parseLocalDateOnly } from '@/lib/bookAnalytics';
import { useDominantImageColor } from '@/hooks/useDominantImageColor';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function dateLabel(value: string) {
  return parseLocalDateOnly(value)!.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
function rangeLabel(range: CalendarRange) {
  const recordedStart = parseLocalDateOnly(range.book.date_started);
  const recordedFinish = parseLocalDateOnly(range.book.date_finished);
  const reversed = recordedStart && recordedFinish && recordedFinish < recordedStart
    ? ` Recorded start: ${dateLabel(range.book.date_started!)}; recorded finish: ${dateLabel(range.book.date_finished!)}.` : '';
  return `${range.book.title}. ${dateLabel(range.start)}${range.end === range.start ? '' : ` – ${dateLabel(range.end)}`}.${range.pauses.length ? ` Paused: ${range.pauses.map(pause => `${dateLabel(pause.start)} – ${dateLabel(pause.end)}`).join('; ')}.` : ' No recorded paused days.'}${reversed}`;
}
function BookPreview({ range }: { range: CalendarRange }) {
  const { book } = range;
  const start = parseLocalDateOnly(book.date_started);
  const finish = parseLocalDateOnly(book.date_finished);
  const ongoing = book.status === 'Reading' || book.status === 'Paused';
  const end = finish ?? (ongoing ? parseLocalDateOnly(range.end) : null);
  // Compare calendar-day numbers so daylight-saving changes cannot shorten a day.
  const days = start && end && end >= start
    ? Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
      - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000) + 1 : null;
  const duration = start && finish && finish < start ? 'Dates out of order'
    : days === null ? 'Not available' : `${days} ${days === 1 ? 'day' : 'days'}`;
  return <div className="space-y-2">
    <div className="flex items-start gap-2">
      <div aria-hidden="true" className="flex h-16 w-11 shrink-0 items-center justify-center overflow-hidden rounded bg-muted shadow-sm">
        {book.cover_url ? <img src={book.cover_url} alt="" className="h-full w-full object-cover object-top" />
          : <BookOpen className="size-5 text-muted-foreground/50" />}
      </div>
      <div className="min-w-0 space-y-0.5 [overflow-wrap:anywhere]">
        <Link to={`/books/${encodeURIComponent(book.id)}`} className="rounded-sm font-heading text-base font-medium italic leading-tight underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring">{book.title}</Link>
        <p className="text-xs text-muted-foreground">{book.authors.length ? book.authors.join(', ') : 'Unknown author'}</p>
        <p className="flex items-center gap-1 text-xs">
          <Star aria-hidden="true" className={`size-3 shrink-0 ${book.rating != null ? 'fill-rating text-rating' : 'text-muted-foreground'}`} />
          <span><span className="sr-only">Rating: </span>{book.rating != null ? `${book.rating} / 5` : 'Not rated'}</span>
        </p>
      </div>
    </div>
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 border-t pt-2 text-xs">
      <dt className="text-muted-foreground">Started</dt><dd className="text-right">{start ? dateLabel(book.date_started!) : 'Not recorded'}</dd>
      <dt className="text-muted-foreground">Finished</dt><dd className="text-right">{finish ? dateLabel(book.date_finished!) : ongoing && start ? book.status === 'Paused' ? 'Paused' : 'In progress' : 'Not recorded'}</dd>
      <dt className="text-muted-foreground">Duration</dt><dd className="text-right">{duration}</dd>
    </dl>
    {range.pauses.length > 0 && <p className="border-t pt-2 text-xs text-muted-foreground">
      {days !== null && 'Duration includes paused days. '}
      Paused: {range.pauses.map(pause => `${dateLabel(pause.start)} – ${dateLabel(pause.end)}`).join('; ')}.
    </p>}
  </div>;
}
export default function ReadingHistoryCalendar({ books, monthKey, today, hasDates }: {
  books: Book[]; monthKey: string; today: Date; hasDates: boolean;
}) {
  const calendar = useMemo(() => buildHistoryCalendar(books, monthKey, today), [books, monthKey, today]);
  return <div className="min-w-0 space-y-4">
      <div className="overflow-hidden rounded-md border" role="group" aria-label="Reading calendar">
        <div className="grid grid-cols-7 bg-muted/40">
          {weekdays.map(day => <div key={day} className="min-w-0 py-2 text-center text-[10px] font-medium sm:text-xs"><abbr title={day} className="no-underline"><span className="sm:hidden">{day.slice(0, 1)}</span><span className="hidden sm:inline">{day.slice(0, 3)}</span></abbr></div>)}
        </div>
        {calendar.weeks.map((week, index) => <div key={index} className="relative grid grid-cols-7 border-t [--lane-height:1.5rem] sm:[--lane-height:2.25rem]" style={{ minHeight: `max(5rem, calc(1.75rem + ${week.lanes} * var(--lane-height) + .5rem))` }}>
          {week.days.map((date, column) => <div key={column} className={`min-w-0 border-r last:border-r-0 ${date === calendar.todayKey ? 'bg-primary/10' : date ? '' : 'bg-muted/20'}`}>
            {date && <div className="px-1 py-1 text-right text-[10px] text-muted-foreground sm:px-2 sm:text-xs"><time dateTime={date} aria-current={date === calendar.todayKey ? 'date' : undefined}>{Number(date.slice(8))}</time></div>}
          </div>)}
          <div className="pointer-events-none absolute inset-x-0 top-7 grid grid-cols-7" style={{ gridTemplateRows: `repeat(${week.lanes}, var(--lane-height))` }}>
            {week.portions.map(portion => <CalendarBookPortion key={portion.range.key} portion={portion} />)}
          </div>
        </div>)}
      </div>
      {!hasDates ? <p className="text-center text-sm text-muted-foreground">Books will appear here after you add reading dates.</p>
        : calendar.ranges.length === 0 && <p className="text-center text-sm text-muted-foreground">No reading history this month</p>}
  </div>;
}

function CalendarBookPortion({ portion }: { portion: CalendarPortion }) {
  const color = useDominantImageColor(portion.range.book.cover_url);
  return <Popover.Root>
    <Popover.Trigger asChild>
      <button type="button" aria-label={`${rangeLabel(portion.range)}${portion.continuesNextMonth ? ' Continues next month.' : ''}`}
        className="pointer-events-auto relative isolate mb-1 h-4 min-w-0 self-end bg-background text-foreground sm:h-6 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        style={{ '--detail-image-color': color, gridColumn: `${portion.column + 1} / span ${portion.span}`, gridRow: portion.range.lane + 1,
          borderTopLeftRadius: portion.roundedStart ? 4 : 0, borderBottomLeftRadius: portion.roundedStart ? 4 : 0,
          borderTopRightRadius: portion.roundedEnd ? 4 : 0, borderBottomRightRadius: portion.roundedEnd ? 4 : 0 } as CSSProperties}>
        <span aria-hidden="true" className="absolute inset-0 flex overflow-hidden" style={{ borderRadius: 'inherit' }}>
          {portion.sections.map((section, i) => <span key={i} className="detail-image-color-band" style={{
            flex: section.days,
            // Share the hero's 18% tint; paused days use a fainter version.
            ...(section.paused ? { background: 'color-mix(in srgb, var(--detail-image-color) 9%, transparent)' } : {}),
          }} />)}
        </span>
        {portion.title && <span className={`relative flex h-full min-w-0 items-center gap-1 px-1 sm:gap-1.5 sm:px-2 ${portion.continuesNextMonth ? 'pr-5 sm:pr-7' : ''}`}>
          {/* Covers rise above the bar; lane spacing keeps them clear of other books. */}
          <span aria-hidden="true" className="flex h-5 w-3.5 shrink-0 self-end items-center justify-center overflow-hidden rounded-[2px] bg-muted shadow-sm ring-1 ring-black/10 sm:h-8 sm:w-5">
            {portion.range.book.cover_url ? <img src={portion.range.book.cover_url} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
              : <BookOpen className="size-2.5 text-muted-foreground sm:size-3" />}
          </span>
          <span className="min-w-0 truncate text-[9px] leading-4 sm:text-xs sm:leading-6">{portion.range.book.title}</span>
        </span>}
        {portion.continuesNextMonth && <ArrowRight aria-hidden="true" className="absolute right-1 top-1/2 size-3 -translate-y-1/2 sm:size-4" />}
      </button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content aria-label={`Reading details for ${portion.range.book.title}`} sideOffset={6} collisionPadding={12} className="z-50 max-h-[var(--radix-popover-content-available-height)] w-60 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-lg border bg-popover p-2.5 text-popover-foreground shadow-lg">
        <BookPreview range={portion.range} />
        <Popover.Arrow className="fill-popover" />
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
