import { PageHeader } from "@/components/design/PageHeader";
import LoadingIndicator from "@/components/LoadingIndicator";
import HistoryMonthNavigation from "@/components/HistoryMonthNavigation";
import { useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BookOpen, CalendarDays, List, RefreshCw } from "lucide-react";
import BookTimeline, { type BookTimelineItem } from "@/components/BookTimeline";
import ReadingHistoryCalendar from "@/components/ReadingHistoryCalendar";
import WrapUpMonthNavigation from "@/components/wrap-ups/WrapUpMonthNavigation";
import WrapUpSlide from "@/components/wrap-ups/WrapUpSlide";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAuth } from "@/context";
import { useBooksContext } from "@/context/BooksContext";
import { parseLocalDateOnly } from "@/lib/bookAnalytics";
import { historyMonths, resolveHistoryMonth, resolveHistoryView, type HistoryView } from "@/lib/readingHistoryCalendar";
import type { Book } from "@/types";

function formatDate(value?: string | null): string {
  const date = parseLocalDateOnly(value ?? undefined);
  if (!date) return "--";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatFinishedDate(value?: string | null): string {
  return value ? formatDate(value) : "No finished date";
}

function formatDaysSpent(book: Book): string {
  const started = parseLocalDateOnly(book.date_started);
  const finished = parseLocalDateOnly(book.date_finished);
  if (!started || !finished) return "--";

  const oneDayMs = 24 * 60 * 60 * 1000;
  const days = Math.max(1, Math.round((finished.getTime() - started.getTime()) / oneDayMs) + 1);
  return `${days} day${days === 1 ? "" : "s"}`;
}

function getHistoryTime(book: Book): number {
  const value = book.date_finished ?? book.date_started ?? book.created_at;
  const time = new Date(value.includes("T") ? value : `${value}T00:00:00`).getTime();
  return Number.isFinite(time) ? time : 0;
}

function getDateLabel(book: Book): { month: string; year: string } {
  const value = book.date_finished ?? book.date_started ?? book.created_at;
  const date = new Date(value.includes("T") ? value : `${value}T00:00:00`);
  if (!Number.isFinite(date.getTime())) return { month: "--", year: "" };
  return {
    month: date.toLocaleDateString(undefined, { month: "short" }).toUpperCase(),
    year: String(date.getFullYear()),
  };
}

export default function ReadingHistory({ embedded = false, headerActionTarget }: { embedded?: boolean; headerActionTarget?: HTMLElement | null } = {}) {
  const historyId = useId();
  const { books, loading, error, reload } = useBooksContext();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const preferenceKey = `reading-journal:reading-history-view:${user?.id ?? "guest"}`;
  const [preference, setPreference] = useState(() => {
    try { return window.localStorage.getItem(preferenceKey); } catch { return null; }
  });
  const [panelMonth, setPanelMonth] = useState<string | null>(null);
  const [today] = useState(() => new Date());
  const view = resolveHistoryView(embedded ? null : params.get("view"), preference);
  const calendarMonths = useMemo(() => historyMonths(books, today), [books, today]);
  const monthKey = resolveHistoryMonth(embedded ? panelMonth : params.get("month"), calendarMonths, today);
  const hasDates = books.some((book) => parseLocalDateOnly(book.date_started) || parseLocalDateOnly(book.date_finished));

  function changeView(next: HistoryView) {
    if (next === view) return;
    setPreference(next);
    try { window.localStorage.setItem(preferenceKey, next); } catch { /* The switch works without storage. */ }
    if (embedded) return;
    const updated = new URLSearchParams(params);
    updated.set("view", next);
    if (next === "calendar") updated.set("month", monthKey);
    setParams(updated);
  }

  function changeMonth(month: string) {
    if (embedded) {
      setPanelMonth(month);
      return;
    }
    const updated = new URLSearchParams(params);
    updated.set("view", "calendar");
    updated.set("month", month);
    setParams(updated);
  }

  const historyBooks = useMemo(
    () =>
      books
        .filter((book) => Boolean(book.date_started || book.date_finished))
        .sort((a, b) => getHistoryTime(b) - getHistoryTime(a) || a.title.localeCompare(b.title)),
    [books],
  );

  const months = useMemo(() => {
    const seen = new Set<string>();
    return historyBooks.flatMap((book) => {
      const { month, year } = getDateLabel(book);
      const key = `${month}-${year}`;
      if (seen.has(key)) return [];
      seen.add(key);
      const date = new Date(getHistoryTime(book));
      return [{
        anchorId: `history-month-${embedded ? `${historyId}-` : ""}${book.id}`,
        bookId: book.id,
        label: month === "--" ? "Unknown month" : date.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
      }];
    });
  }, [embedded, historyBooks, historyId]);

  const timelineItems = useMemo<BookTimelineItem[]>(
    () =>
      historyBooks.map((book, index) => ({
        anchorId: months.find((month) => month.bookId === book.id)?.anchorId,
        book,
        dateLabel: getDateLabel(book),
        subtitle: book.authors.length > 0 ? book.authors.join(", ") : "Unknown author",
        showDate: true,
        showPoint: true,
        showDivider: index < historyBooks.length - 1,
        details: (
          <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
            <span>Started: {formatDate(book.date_started)}</span>
            <span>Finished: {formatFinishedDate(book.date_finished)}</span>
            <span>Days spent: {formatDaysSpent(book)}</span>
          </div>
        ),
      })),
    [historyBooks, months],
  );

  if (loading) {
    return (
      <LoadingIndicator variant="page" />
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <Button type="button" variant="outline" size="sm" onClick={() => reload()}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Try again
        </Button>
      </div>
    );
  }

  const viewSwitch = (
    <SegmentedControl<HistoryView>
      label="Reading history view"
      value={view}
      onChange={changeView}
      size="xs"
      options={[
        { value: "timeline", label: <List aria-hidden="true" />, accessibleLabel: "Timeline" },
        { value: "calendar", label: <CalendarDays aria-hidden="true" />, accessibleLabel: "Calendar" },
      ]}
    />
  );

  return (
    <div className="min-w-0 space-y-4">
      {embedded ? headerActionTarget && createPortal(viewSwitch, headerActionTarget) : (
        <PageHeader title="Reading History" headingClassName="text-base sm:text-2xl" info="Books you started or finished." action={viewSwitch} />
      )}

      {view === "calendar" ? (
        <div className="space-y-4">
          <WrapUpMonthNavigation
            monthKey={monthKey}
            months={calendarMonths}
            onSelectMonth={changeMonth}
            label="Reading history month"
            dialogTitle="Choose a month"
            confirmLabel="Open month"
            headingClassName="text-lg sm:text-xl"
          />
          <WrapUpSlide monthKey={monthKey}>
            {(key) => <ReadingHistoryCalendar books={books} monthKey={key} today={today} hasDates={hasDates} />}
          </WrapUpSlide>
        </div>
      ) : timelineItems.length > 0 ? (
        <div className="pr-4">
          <BookTimeline items={timelineItems} onBook={(book) => navigate(`/books/${book.id}`)} />
          {(!embedded || months.length > 1) && <HistoryMonthNavigation months={months} embedded={embedded} />}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <BookOpen className="h-10 w-10 text-muted-foreground/40" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">Books will appear here after you add reading dates.</p>
        </div>
      )}
    </div>
  );
}
