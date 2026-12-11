import { StatCard } from "@/components/design/IllustratedStatCard";
import { PageHeader } from "@/components/design/PageHeader";
import LoadingIndicator from "@/components/LoadingIndicator";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import {
  Award,
  BookOpen,
  CalendarDays,
  Clock,
  Gauge,
  Layers3,
  Medal,
  RefreshCw,
  Trophy,
} from "lucide-react";

import { ChartSection, ChartYearNavigation } from "@/components/design/ChartSection";
import ReadingActivityChart from "@/components/ReadingActivityChart";
import {
  AppHeading,
  VerticalBarChart,
} from "@/components/design";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { useBooksContext } from "@/context/BooksContext";
import {
  buildAnalyticsDashboardData,
  type AnalyticsDashboardData,
  type TimeBucket,
} from "@/lib/analyticsDashboard";
import { estimateChartReadingTime } from "@/lib/chartReadingTime";
import { fetchReadingLogs } from "@/lib/books";
import { parseLocalDateOnly } from "@/lib/bookAnalytics";
import { calculateReadingHabits } from "@/lib/readingHabits";
import type { Book, ReadingLog } from "@/types";

type MonthlyTrendMetric = "books" | "pages" | "minutes";
type AnalyticsCategory = "genre" | "book";

function getAnalyticsCategoryTitle(category: AnalyticsCategory): string {
  if (category === "genre") return "Genre Analytics";
  return "Book Analytics";
}

function parseAnalyticsCategory(value?: string): AnalyticsCategory | null {
  if (value === "genre" || value === "book") return value;
  return null;
}

function getHabitsRangeIso(): { startIso: string; endIso: string } {
  const now = new Date();
  const endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const startDate = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return {
    startIso: startDate.toISOString(),
    endIso: endDate.toISOString(),
  };
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(value);
}

function formatReadingTime(totalMinutes: number | null): string {
  if (totalMinutes === null || totalMinutes <= 0) return "No data";
  const rounded = Math.round(totalMinutes);
  const hours = Math.floor(rounded / 60);
  const minutes = rounded % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

function formatSpeed(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "No data";
  return `${value.toFixed(1)} pages/hour`;
}

function formatDurationWords(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  const days = Math.floor(rounded / 1440);
  const hours = Math.floor(rounded % 1440 / 60);
  const minutes = rounded % 60;
  const unit = (value: number, name: "day" | "hour" | "minute") => new Intl.NumberFormat("en", {
    style: "unit", unit: name, unitDisplay: "long",
  }).format(value);

  if (days > 0) return hours > 0 ? `${unit(days, "day")} and ${unit(hours, "hour")}` : unit(days, "day");
  if (hours > 0) return minutes > 0 ? `${unit(hours, "hour")} and ${unit(minutes, "minute")}` : unit(hours, "hour");
  return minutes > 0 ? unit(minutes, "minute") : "less than a minute";
}

// City of Vienna's archived Hauptbücherei video reports approximately 316,000 books.
const hauptbuechereiBooks = 316_000;

interface ComparisonBook {
  id: string;
  title: string;
  pages: number;
  rating: number;
}

function getComparisonBooks(books: Book[]) {
  const ratedBooks = books.flatMap<ComparisonBook>((book) => {
    const { id, title, total_pages: pages, rating } = book;
    if (!pages || !Number.isFinite(pages) || pages <= 0 || !rating || rating < 4) return [];
    return [{ id, title, pages, rating }];
  });
  const byLength = ratedBooks.sort((a, b) => b.pages - a.pages || b.rating - a.rating || a.title.localeCompare(b.title));
  const longBook = byLength[0];
  const shortBook = byLength.reduce<ComparisonBook | undefined>((shortest, book) => {
    if (book.id === longBook?.id) return shortest;
    return !shortest || book.pages < shortest.pages ? book : shortest;
  }, undefined);
  return { longBook, shortBook };
}

function getBooksComparison(books: number): string | undefined {
  if (books <= 0) return;
  const share = (books / hauptbuechereiBooks).toLocaleString("en", {
    style: "percent", maximumSignificantDigits: 2,
  });
  return `That’s about ${share} of the books in Vienna’s Hauptbücherei.`;
}

function getPagesComparison(pages: number, book: ComparisonBook | undefined): React.ReactNode {
  if (pages <= 0 || !book) return;
  const equivalent = pages / book.pages;
  if (equivalent < 1) {
    const share = equivalent.toLocaleString("en", { style: "percent", maximumSignificantDigits: 2 });
    return <>That’s about {share} of <em>{book.title}</em>.</>;
  }
  const count = equivalent.toLocaleString("en", { maximumFractionDigits: 1 });
  return <>That’s like reading <em>{book.title}</em> {count === "1" ? "once" : `${count} times`}.</>;
}

function getBookSubtitle(book?: Book): string | null {
  if (!book) return null;
  return book.authors.length > 0 ? book.authors.join(", ") : null;
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <AppHeading level={3} as="h2">{title}</AppHeading>
        {action}
      </div>
      {children}
    </section>
  );
}

function DetailSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <AppHeading level={4} as="h3">{title}</AppHeading>
      {children}
    </section>
  );
}

function monthlyChartData(data: (TimeBucket & { displayValue?: string })[], year: number) {
  const values = new Map(data.map((point) => [point.key, point]));
  const monthLabel = new Intl.DateTimeFormat("en", { month: "short" });
  const fullLabel = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });

  return Array.from({ length: 12 }, (_, month) => {
    const date = new Date(year, month, 1);
    const key = `${year}-${String(month + 1).padStart(2, "0")}`;
    const axisLabel = monthLabel.format(date);
    return { key, label: fullLabel.format(date), axisLabel, value: values.get(key)?.value ?? 0, displayValue: values.get(key)?.displayValue };
  });
}

function RankedList({ items, empty }: { items: Array<{ label: string; value: string }>; empty: string }) {
  if (items.length === 0) {
    return <p className="mt-3 text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <ol className="mt-3 space-y-2">
      {items.map((item, index) => (
        <li key={item.label} className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0 truncate">
            <span className="mr-2 text-xs text-muted-foreground">{index + 1}</span>
            {item.label}
          </span>
          <span className="shrink-0 text-xs font-medium text-muted-foreground">{item.value}</span>
        </li>
      ))}
    </ol>
  );
}

function GenreAnalyticsContent({
  analytics,
  books,
}: {
  analytics: AnalyticsDashboardData;
  books: Book[];
}) {
  return (
    <div className="space-y-4">
      {books.some((book) => book.status === "DNF") && <DetailSection title="Most Abandoned Genres">
        <div className="rounded-lg bg-muted/20 p-4">
          {analytics.completion.hasEnoughDnfData ? (
            <RankedList
              items={analytics.completion.abandonedGenres.map((genre) => ({
                label: genre.label,
                value: `${genre.value} DNF`,
              }))}
              empty="DNF books do not have genre data yet."
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              This appears after at least 3 DNF books, so one abandoned book does not create a misleading pattern.
            </p>
          )}
        </div>
      </DetailSection>}
    </div>
  );
}

function BookAnalyticsContent({
  analytics,
  habits,
  books,
}: {
  analytics: AnalyticsDashboardData;
  habits: ReturnType<typeof calculateReadingHabits>;
  books: Book[];
}) {
  const weeks = 52;
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (weeks * 7 - 1));
  const finishedInRange = books.filter((book) => {
    if (book.status !== "Finished") return false;
    const finished = parseLocalDateOnly(book.date_finished);
    return finished && finished >= start && finished <= today;
  }).length;
  const booksPerWeek = (finishedInRange / weeks).toLocaleString("en", { maximumFractionDigits: 2 });

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Books per Week"
          value={booksPerWeek}
          detail="Average over the last 52 weeks"
          icon={BookOpen}
        />
        <StatCard
          label="Usual Reading Hour"
          value={habits.usualTime.dominantHourLabel ?? "No data"}
          icon={Clock}
          tone="time"
        />
        <StatCard
          label="Day of Week You Read Most"
          value={analytics.insights.mostReadWeekday ?? "No data"}
          icon={CalendarDays}
          tone="pages"
        />
      </div>
      <AppHeading level={4} as="h2" className="pt-4">Book Spotlights</AppHeading>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <HallOfFameCard label="Longest Reading Session" record={analytics.hallOfFame.longestSession} icon={Trophy} />
        <HallOfFameCard label="Most Pages In One Day" record={analytics.hallOfFame.mostPagesOneDay} icon={Award} />
        <HallOfFameCard label="Fastest Finished Book" record={analytics.hallOfFame.fastestFinishedBook} icon={Medal} />
        <HallOfFameCard label="Longest Finished Book" record={analytics.hallOfFame.longestFinishedBook} icon={BookOpen} />
        <HallOfFameCard label="Longest Completion Time" record={analytics.hallOfFame.longestCompletionTime} icon={Clock} />
      </div>
    </div>
  );
}

function AnalyticsCategoryPanel({
  activeCategory,
  analytics,
  habits,
  books,
}: {
  activeCategory: AnalyticsCategory;
  analytics: AnalyticsDashboardData;
  habits: ReturnType<typeof calculateReadingHabits>;
  books: Book[];
}) {

  return (
    <div className="space-y-4">
      {activeCategory === "genre" ? (
        <GenreAnalyticsContent analytics={analytics} books={books} />
      ) : null}

      {activeCategory === "book" ? (
        <BookAnalyticsContent analytics={analytics} habits={habits} books={books} />
      ) : null}
    </div>
  );
}

function HallOfFameCard({
  record,
  label,
  icon: Icon,
}: {
  record: AnalyticsDashboardData["hallOfFame"][keyof AnalyticsDashboardData["hallOfFame"]];
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  const book = record?.book;
  const subtitle = getBookSubtitle(book);
  return (
    <StatCard
      label={record?.label ?? label}
      value={record?.value ?? "No data"}
      icon={Icon}
      tone="achievement"
      coverUrl={book?.cover_url}
      detail={book && (
        <>
          <p className="break-words text-foreground">
            <Link to={`/books/${encodeURIComponent(book.id)}`} className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
              {book.title}
            </Link>
          </p>
          {subtitle && <p className="break-words">{subtitle}</p>}
        </>
      )}
    />
  );
}

export default function Analytics() {
  const { category } = useParams();
  const { books, loading: booksLoading, error: booksError } = useBooksContext();
  const [allLogs, setLogs] = useState<ReadingLog[]>([]);
  const logs = useMemo(() => {
    const libraryIds = new Set(books.map((book) => book.id));
    return allLogs.filter((log) => libraryIds.has(log.book_id));
  }, [allLogs, books]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState<string | null>(null);
  const currentYear = new Date().getFullYear();
  const [selectedTrendYear, setSelectedTrendYear] = useState(currentYear);
  const [monthlyTrendMetric, setMonthlyTrendMetric] = useState<MonthlyTrendMetric>("books");

  const habitsRange = useMemo(() => getHabitsRangeIso(), []);
  const habitsStartMs = useMemo(() => new Date(habitsRange.startIso).getTime(), [habitsRange.startIso]);
  const habitsEndMs = useMemo(() => new Date(habitsRange.endIso).getTime(), [habitsRange.endIso]);
  const habitsLogs = useMemo(
    () =>
      logs.filter((log) => {
        const loggedAt = new Date(log.logged_at).getTime();
        return loggedAt >= habitsStartMs && loggedAt <= habitsEndMs;
      }),
    [habitsEndMs, habitsStartMs, logs]
  );
  const habits = useMemo(
    () => calculateReadingHabits(habitsLogs, habitsRange.startIso, habitsRange.endIso),
    [habitsLogs, habitsRange.endIso, habitsRange.startIso]
  );
  const analytics = useMemo(() => buildAnalyticsDashboardData(books, logs), [books, logs]);

  const earliestTrendYear = Math.min(
    currentYear,
    Number(analytics.trends.booksFinishedByMonth[0]?.key.slice(0, 4) ?? currentYear),
    Number(analytics.trends.pagesReadByMonth[0]?.key.slice(0, 4) ?? currentYear),
  );
  const trendYear = Math.max(earliestTrendYear, Math.min(currentYear, selectedTrendYear));

  const { booksFinished, pagesRead, readingMinutes, averageSpeed } = analytics.overview;
  const { longBook, shortBook } = useMemo(() => getComparisonBooks(books), [books]);
  const showReadingLogDetails = !logsLoading && !logsError;

  async function loadReadingLogs() {
    try {
      setLogsLoading(true);
      setLogsError(null);
      const data = await fetchReadingLogs();
      setLogs(data);
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : "Failed to load reading activity");
    } finally {
      setLogsLoading(false);
    }
  }

  useEffect(() => {
    loadReadingLogs();
  }, []);

  const isLoading = booksLoading || logsLoading;
  const readingTime = useMemo(() => estimateChartReadingTime(logs), [logs]);
  const monthlyReadingTime = useMemo(() => {
    const totals = new Map<string, { minutes: number; estimated: boolean }>();
    for (const entry of readingTime) {
      const date = new Date(entry.loggedAt);
      if (!Number.isFinite(date.getTime())) continue;
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const total = totals.get(key) ?? { minutes: 0, estimated: false };
      total.minutes += entry.minutes;
      total.estimated ||= entry.estimated;
      totals.set(key, total);
    }

    return analytics.trends.readingMinutesByMonth.map((point) => {
      const total = totals.get(point.key);
      const value = total?.minutes ?? 0;
      return { ...point, value, displayValue: total?.estimated ? `${formatNumber(value)} min (includes estimates)` : undefined };
    });
  }, [analytics.trends.readingMinutesByMonth, readingTime]);

  const monthlyTrendChart = useMemo(() => {
    if (monthlyTrendMetric === "pages") {
      return {
        title: "Pages read per month",
        data: analytics.trends.pagesReadByMonth,
        unit: "pages" as const,
      };
    }

    if (monthlyTrendMetric === "minutes") {
      return {
        title: "Reading Time per month",
        data: monthlyReadingTime,
        unit: "minutes" as const,
      };
    }

    return {
      title: "Books finished per month",
      data: analytics.trends.booksFinishedByMonth,
      unit: "books" as const,
    };
  }, [
    analytics.trends.booksFinishedByMonth,
    analytics.trends.pagesReadByMonth,
    monthlyReadingTime,
    monthlyTrendMetric,
  ]);
  const trendData = monthlyChartData(monthlyTrendChart.data, trendYear);
  const trendMaximum = useMemo(() => monthlyTrendChart.data.reduce((maximum, point) => {
    const year = Number(point.key.slice(0, 4));
    return year >= earliestTrendYear && year <= currentYear ? Math.max(maximum, point.value) : maximum;
  }, 0), [monthlyTrendChart, earliestTrendYear, currentYear]);
  const elapsedMonths = trendYear === currentYear ? new Date().getMonth() + 1 : 12;
  const monthlyAverage = trendData.slice(0, elapsedMonths).reduce((sum, point) => sum + point.value, 0) / elapsedMonths;
  const averageUnit = monthlyTrendChart.unit === "minutes" ? "min" : monthlyTrendChart.unit;

  const routeCategory = parseAnalyticsCategory(category);

  if (category && routeCategory === null) {
    return <Navigate to="/statistics" replace />;
  }

  if (routeCategory) {
    return (
      <div className="space-y-8">
        <div className="space-y-3">
          <Link to="/statistics" className="text-sm font-medium text-primary hover:underline">
            &lt;- Back to Analytics
          </Link>
          <PageHeader title={getAnalyticsCategoryTitle(routeCategory)} />
        </div>

        {booksError ? <p className="text-sm text-destructive">{booksError}</p> : null}
        {logsError ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-destructive">
            <span>{logsError}</span>
            <Button type="button" variant="outline" size="sm" onClick={loadReadingLogs}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Retry
            </Button>
          </div>
        ) : null}

        {isLoading ? <LoadingIndicator label="Loading reading analytics…" /> : <AnalyticsCategoryPanel
          activeCategory={routeCategory}
          analytics={analytics}
          habits={habits}
          books={books}
        />}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Insights" headingClassName="text-2xl" className="min-h-0 pb-0" />

      {booksError ? <p className="text-sm text-destructive">{booksError}</p> : null}
      {logsError ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          <span>{logsError}</span>
          <Button type="button" variant="outline" size="sm" onClick={loadReadingLogs}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Retry
          </Button>
        </div>
      ) : null}

      {booksLoading ? <LoadingIndicator variant="page" label="Loading reading analytics…" /> : <>
        <section aria-label="Key statistics">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Books Finished"
              value={formatNumber(booksFinished)}
              detail={getBooksComparison(booksFinished)}
              icon={BookOpen}
            />
            <StatCard
              label="Pages Read"
              value={formatNumber(pagesRead)}
              detail={getPagesComparison(pagesRead, longBook)}
              icon={Layers3}
              tone="pages"
            />
            <StatCard
              label="Reading Time"
              value={logsLoading ? <LoadingIndicator variant="inline" label="Loading reading time…" /> : formatReadingTime(readingMinutes)}
              detail={showReadingLogDetails && readingMinutes && readingMinutes > 0
                ? `That’s about ${formatDurationWords(readingMinutes)} spent reading.`
                : undefined}
              icon={Clock}
              tone="time"
            />
            <StatCard
              label="Average Speed"
              value={logsLoading ? <LoadingIndicator variant="inline" label="Loading reading speed…" announce={false} /> : formatSpeed(averageSpeed)}
              detail={showReadingLogDetails && shortBook && averageSpeed && averageSpeed > 0
                ? <>At this pace, you could read <em>{shortBook.title}</em> in about {formatDurationWords(shortBook.pages * 60 / averageSpeed)}.</>
                : undefined}
              icon={Gauge}
              tone="achievement"
            />
          </div>
        </section>

        <div className="space-y-10">
          <ChartSection
            title={monthlyTrendChart.title}
            action={
              <SegmentedControl<MonthlyTrendMetric>
                label="Reading trend metric"
                value={monthlyTrendMetric}
                onChange={setMonthlyTrendMetric}
                options={[
                  { value: "books", label: "Books" },
                  { value: "pages", label: "Pages" },
                  { value: "minutes", label: "Time" },
                ]}
              />
            }
          >
            {monthlyTrendMetric !== "books" && (logsLoading || logsError) ? (
              <div className="rj-chart-surface">
                {logsLoading ? <LoadingIndicator label="Loading reading trend…" announce={false} /> : (
                  <p className="text-sm text-muted-foreground">Reading logs are unavailable.</p>
                )}
              </div>
            ) : (
              <VerticalBarChart
                data={trendData}
                yAxisMaximum={trendMaximum}
                referenceLine={monthlyAverage > 0 ? {
                  value: monthlyAverage,
                  animationKey: monthlyTrendMetric,
                  label: `Average · ${monthlyAverage.toLocaleString("en", { maximumFractionDigits: 1 })} ${averageUnit}/month`,
                } : undefined}
                formatValue={(value) => monthlyTrendChart.unit === "minutes" ? `${formatNumber(value)} min` : formatNumber(value)}
                yAxisClassName="grid-cols-[max-content_minmax(0,1fr)]"
                yAxisLabelClassName="text-left"
                showAllXLabels
                showEmptySeries
              />
            )}
            <ChartYearNavigation year={trendYear} earliestYear={earliestTrendYear} currentYear={currentYear} onChange={setSelectedTrendYear} />
          </ChartSection>

          <div>
            {logsLoading ? (
              <LoadingIndicator label="Loading reading activity…" announce={false} />
            ) : logsError ? null : (
              <ReadingActivityChart logs={logs} readingTime={readingTime} />
            )}
          </div>
        </div>

        {books.some((book) => book.status === "DNF") && <Section title="Genre Analytics">
          {logsLoading ? <LoadingIndicator label="Loading genre analytics…" announce={false} /> : <GenreAnalyticsContent analytics={analytics} books={books} />}
        </Section>}

        {logsLoading ? <LoadingIndicator label="Loading book analytics…" announce={false} /> : <BookAnalyticsContent analytics={analytics} habits={habits} books={books} />}

      </>}
    </div>
  );
}
