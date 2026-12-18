import { useMemo, useState } from "react";
import { ChartPeriodNavigation, ChartSection } from "@/components/design/ChartSection";
import LineChart from "@/components/design/LineChart";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { estimateChartReadingTime } from "@/lib/chartReadingTime";
import type { ReadingLog } from "@/types";

type ActivityRange = "week" | "month";

function dateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

function periodStart(date: Date, range: ActivityRange): Date {
  const offset = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), range === "week" ? date.getDate() - offset : 1);
}

function shiftPeriod(start: Date, range: ActivityRange, amount: number): Date {
  return range === "week"
    ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + amount * 7)
    : new Date(start.getFullYear(), start.getMonth() + amount, 1);
}

function fromDateKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export default function ReadingActivityChart({ logs, readingTime }: { logs: ReadingLog[]; readingTime: ReturnType<typeof estimateChartReadingTime> }) {
  const [range, setRange] = useState<ActivityRange>("month");
  const [selectedStart, setSelectedStart] = useState<string>();
  const today = new Date();
  const todayKey = dateKey(today);
  const latestStart = dateKey(periodStart(today, range));
  const oldestAllowedStart = dateKey(shiftPeriod(fromDateKey(latestStart), range, -3));
  const earliestStart = useMemo(() => logs.reduce((earliest, log) => {
    const date = new Date(log.logged_at);
    if (!Number.isFinite(date.getTime())) return earliest;
    const start = dateKey(periodStart(date, range));
    const allowedStart = start < oldestAllowedStart ? oldestAllowedStart : start;
    return allowedStart < earliest ? allowedStart : earliest;
  }, latestStart), [latestStart, logs, oldestAllowedStart, range]);
  const startKey = selectedStart && selectedStart >= earliestStart && selectedStart <= latestStart
    ? selectedStart
    : latestStart;
  const start = fromDateKey(startKey);
  const periodEnd = shiftPeriod(start, range, 1);
  periodEnd.setDate(periodEnd.getDate() - 1);
  const endKey = dateKey(periodEnd);
  const shortDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
  const firstDayLabel = start.getFullYear() === periodEnd.getFullYear()
    ? shortDate.format(start)
    : `${shortDate.format(start)}, ${start.getFullYear()}`;
  const rangeLabel = range === "month"
    ? new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(start)
    : `${firstDayLabel} – ${shortDate.format(periodEnd)}, ${periodEnd.getFullYear()}`;
  const scaleStart = dateKey(shiftPeriod(periodStart(today, "month"), "month", -3));
  const { dailyTotals, activityMaximum } = useMemo(() => {
    const dailyTotals = new Map<string, { minutes: number; untimedPages: number; estimated: boolean }>();
    let activityMaximum = 0;
    let hasUntimedPages = false;

    for (const entry of readingTime) {
      const date = new Date(entry.loggedAt);
      if (!Number.isFinite(date.getTime())) continue;
      const key = dateKey(date);
      if (key < scaleStart || key > todayKey) continue;
      const total = dailyTotals.get(key) ?? { minutes: 0, untimedPages: 0, estimated: false };
      total.minutes += entry.minutes;
      total.untimedPages += entry.untimedPages;
      total.estimated ||= entry.estimated;
      dailyTotals.set(key, total);
      activityMaximum = Math.max(activityMaximum, total.minutes);
      hasUntimedPages ||= entry.untimedPages > 0;
    }
    return { dailyTotals, activityMaximum: activityMaximum || (hasUntimedPages ? 2 : 0) };
  }, [readingTime, scaleStart, todayKey]);

  const data = useMemo(() => {
    const end = fromDateKey(endKey < todayKey ? endKey : todayKey);
    const fullLabel = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });
    const axisLabel = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

    const points = [];
    for (const date = fromDateKey(startKey); date <= end; date.setDate(date.getDate() + 1)) {
      const key = dateKey(date);
      const { minutes, untimedPages, estimated } = dailyTotals.get(key) ?? { minutes: 0, untimedPages: 0, estimated: false };
      const timeLabel = `${Math.round(minutes).toLocaleString("en")} min${estimated ? " (includes estimates)" : ""}`;
      const pagesLabel = `${untimedPages.toLocaleString("en")} pages without recorded time`;
      const displayValue = untimedPages > 0
        ? minutes > 0 ? `${timeLabel} · ${pagesLabel}` : pagesLabel
        : estimated ? timeLabel : undefined;
      points.push({
        key,
        label: fullLabel.format(date),
        axisLabel: axisLabel.format(date),
        value: minutes,
        displayValue,
      });
    }
    return points;
  }, [dailyTotals, endKey, startKey, todayKey]);

  const averageMinutes = data.reduce((sum, point) => sum + point.value, 0) / data.length;

  return (
    <ChartSection
      title="Reading Activity"
      action={
        <SegmentedControl<ActivityRange>
          label="Reading activity date range"
          value={range}
          onChange={(next) => {
            if (next === range) return;
            setRange(next);
            setSelectedStart(undefined);
          }}
          size="xs"
          options={[
            { value: "week", label: "Weekly" },
            { value: "month", label: "Monthly" },
          ]}
        />
      }
    >
      <LineChart
        key={range}
        variant="timeline"
        data={data}
        maxXLabels={5}
        yAxisMaximum={activityMaximum}
        referenceLine={averageMinutes > 0 ? {
          value: averageMinutes,
          label: `Average · ${averageMinutes.toLocaleString("en", { maximumFractionDigits: 1 })} min/day`,
        } : undefined}
        ariaLabel="Reading minutes over time"
        formatValue={(value) => `${Math.round(value).toLocaleString("en")} min`}
        empty="No reading time or pages recorded in this range."
      />
      <ChartPeriodNavigation
        label={rangeLabel}
        period={range}
        onPrevious={startKey > earliestStart ? () => setSelectedStart(dateKey(shiftPeriod(start, range, -1))) : undefined}
        onNext={startKey < latestStart ? () => setSelectedStart(dateKey(shiftPeriod(start, range, 1))) : undefined}
      />
    </ChartSection>
  );
}
