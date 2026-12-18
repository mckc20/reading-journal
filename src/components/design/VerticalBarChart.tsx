import { useMemo, useState, type ReactNode } from "react";
import { AppHeading } from "@/components/design/Typography";
import { ChartReferenceLegend, ChartReferenceLine } from "@/components/design/ChartReferenceLine";
import ChartTooltip from "@/components/design/ChartTooltip";
import { useChartEntrance } from "@/hooks/useChartEntrance";
import { cn } from "@/lib/utils";

export interface ChartDatum {
  key: string;
  label: string;
  value: number;
  displayValue?: string;
  axisLabel?: string;
  mobileAxisLabel?: string;
}

interface VerticalBarChartProps {
  title?: ReactNode;
  data: ChartDatum[];
  formatValue: (value: number) => string;
  empty?: ReactNode;
  action?: ReactNode;
  highlightKey?: string | null;
  showAllXLabels?: boolean;
  yAxisClassName?: string;
  yAxisLabelClassName?: string;
  yAxisMaximum?: number;
  showEmptySeries?: boolean;
  referenceLine?: { value: number; label: string; animationKey?: string };
}

export default function VerticalBarChart({
  title,
  data,
  formatValue,
  empty = "No data for this chart yet.",
  action,
  highlightKey,
  showAllXLabels = false,
  yAxisClassName = "grid-cols-[3rem_1fr]",
  yAxisLabelClassName = "text-right",
  yAxisMaximum = 0,
  showEmptySeries = false,
  referenceLine,
}: VerticalBarChartProps) {
  const motion = useChartEntrance<HTMLDivElement>();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const maxValue = Math.max(...data.map((point) => point.value), 0);
  const yAxisMax = Math.max(maxValue, yAxisMaximum) || (showEmptySeries ? 2 : 1);
  const showReferenceLine = referenceLine && referenceLine.value >= 0 && referenceLine.value <= yAxisMax;
  const yTicks = [yAxisMax, yAxisMax / 2, 0];
  const chartHeight = 176;
  const getBarHeight = (value: number) =>
    value > 0 ? Math.max(Math.round((value / yAxisMax) * chartHeight), 4) : 0;
  const activePoint = activeKey ? data.find((point) => point.key === activeKey) ?? null : null;
  const activePointIndex = activePoint ? data.findIndex((point) => point.key === activePoint.key) : -1;
  const activePointXPercent =
    activePointIndex < 0 || data.length === 0 ? 0 : ((activePointIndex + 0.5) / data.length) * 100;

  const labelStep = useMemo(() => {
    if (showAllXLabels) return 1;
    if (data.length <= 10) return 1;
    if (data.length <= 28) return 2;
    if (data.length <= 42) return 3;
    if (data.length <= 56) return 4;
    return 7;
  }, [data.length, showAllXLabels]);
  const gridStyle = useMemo(
    () => ({ gridTemplateColumns: `repeat(${Math.max(data.length, 1)}, minmax(0, 1fr))` }),
    [data.length],
  );

  return (
    <div {...motion} className="rj-chart-surface">
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {title ? <AppHeading level={4} className="italic">{title}</AppHeading> : <span />}
          {action}
        </div>
      )}
      {data.length === 0 || (maxValue <= 0 && !showEmptySeries) ? (
        <div className="mt-4 flex min-h-36 items-center justify-center rounded-lg bg-muted/20 px-4 text-center text-sm text-muted-foreground">
          {empty}
        </div>
      ) : (
        <div className={cn("space-y-2", title || action ? "mt-4" : "")}>
          <div className={cn("grid gap-2", yAxisClassName)}>
            <div className={cn("flex h-44 flex-col justify-between text-[10px] text-muted-foreground", yAxisLabelClassName)}>
              {yTicks.map((tick, index) => (
                <span key={`${tick}-${index}`}>{formatValue(tick)}</span>
              ))}
            </div>
            <div className="min-w-0">
              <div className="w-full space-y-2 px-1">
                <div className="relative h-44 w-full">
                  <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                    <div className="border-t border-border/70" />
                    <div className="border-t border-border/50" />
                    <div className="border-t border-border/70" />
                  </div>
                  {showReferenceLine && (
                    <ChartReferenceLine
                      key={referenceLine.animationKey}
                      value={referenceLine.value}
                      max={yAxisMax}
                      animate={referenceLine.animationKey !== undefined}
                    />
                  )}

                  {activePoint && activePointIndex >= 0 && (
                    <ChartTooltip
                      xPercent={activePointXPercent}
                      y={chartHeight - getBarHeight(activePoint.value)}
                      barCount={data.length}
                    >
                      {activePoint.label}: {activePoint.displayValue ?? formatValue(activePoint.value)}
                    </ChartTooltip>
                  )}

                  <div className="relative grid h-full w-full items-end" style={gridStyle}>
                    {data.map((point, index) => {
                      const barHeight = getBarHeight(point.value);
                      const highlighted = point.key === highlightKey;

                      return (
                        <button
                          key={point.key}
                          type="button"
                          className="group flex h-full min-w-0 items-end justify-center rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                          onMouseEnter={() => setActiveKey(point.key)}
                          onMouseLeave={() => setActiveKey(null)}
                          onFocus={() => setActiveKey(point.key)}
                          onBlur={() => setActiveKey(null)}
                          aria-label={`${point.label}: ${point.displayValue ?? formatValue(point.value)}`}
                        >
                          <div
                            className={cn(
                              "rj-chart-bar w-[70%] max-w-8 rounded-t-sm transition-colors group-hover:bg-primary",
                              highlighted ? "bg-rating" : "bg-primary/85",
                            )}
                            style={{ height: `${barHeight}px`, animationDelay: `${index / data.length * 150}ms` }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid w-full" style={gridStyle}>
                  {data.map((point, index) => (
                    <span
                      key={`${point.key}-label`}
                      className="min-w-0 text-center text-[10px] leading-tight text-muted-foreground"
                    >
                      {point.mobileAxisLabel !== undefined ? <>
                        <span className="sm:hidden">{(data.length - 1 - index) % 2 === 0 ? point.mobileAxisLabel : ""}</span>
                        <span className="hidden sm:inline">{data.length <= 10 || index === 0 || index === data.length - 1 || index % labelStep === 0 ? point.axisLabel ?? point.label : ""}</span>
                      </> : data.length <= 10 ||
                      index === 0 ||
                      index === data.length - 1 ||
                      index % labelStep === 0
                        ? point.axisLabel ?? point.label
                        : ""}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
          {showReferenceLine && <ChartReferenceLegend label={referenceLine.label} />}
        </div>
      )}
    </div>
  );
}
