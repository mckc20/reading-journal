import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { AppHeading } from "@/components/design/Typography";
import { curvedLinePath } from "@/lib/chartLinePath";
import { ChartReferenceLegend, ChartReferenceLine } from "@/components/design/ChartReferenceLine";
import ChartScrubGuide from "@/components/design/ChartScrubGuide";
import { useChartScrub } from "@/hooks/useChartScrub";
import ChartTooltip from "@/components/design/ChartTooltip";
import type { ChartDatum } from "@/components/design/VerticalBarChart";
import { useChartEntrance } from "@/hooks/useChartEntrance";
import { useChartPointTransition } from "@/hooks/useChartPointTransition";
import { cn } from "@/lib/utils";

interface LineChartProps {
  title?: ReactNode;
  data: ChartDatum[];
  formatValue: (value: number) => string;
  empty?: ReactNode;
  ariaLabel?: string;
  maxXLabels?: number;
  yAxisMaximum?: number;
  referenceLine?: { value: number; label: string };
  variant?: "default" | "timeline";
}

export default function LineChart({
  title,
  data,
  formatValue,
  empty = "No data for this chart yet.",
  ariaLabel = "Line chart",
  variant = "default",
  maxXLabels,
  yAxisMaximum = 0,
  referenceLine,
}: LineChartProps) {
  const timeline = variant === "timeline";
  const gradientId = `line-chart-fill-${useId().replace(/:/g, "")}`;
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const motion = useChartEntrance<HTMLDivElement>();
  const chartRef = motion.ref;
  useEffect(() => {
    if (activeKey === null) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !chartRef.current?.contains(event.target)) setActiveKey(null);
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveKey(null);
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissEscape);
    };
  }, [activeKey, chartRef]);
  const maxValue = Math.max(...data.map((point) => point.value), 0);
  const scaleMaximum = Math.max(maxValue, yAxisMaximum);
  const showPlot = data.length > 0 && (scaleMaximum > 0 || data.some((point) => point.displayValue !== undefined));
  const yAxisMax = scaleMaximum || 1;
  const yTicks = [yAxisMax, yAxisMax / 2, 0];
  const chartHeight = 176;
  const points = useMemo(() => {
    if (data.length === 0) return [];
    if (data.length === 1) {
      return [{ ...data[0], x: 50, y: chartHeight - (data[0].value / yAxisMax) * chartHeight }];
    }

    return data.map((point, index) => ({
      ...point,
      x: (timeline ? 1.5 : 0) + (index / (data.length - 1)) * (timeline ? 98.5 : 100),
      y: chartHeight - (point.value / yAxisMax) * chartHeight,
    }));
  }, [data, yAxisMax, timeline]);
  const activePoint = activeKey ? points.find((point) => point.key === activeKey) ?? null : null;
  const labelStep = useMemo(() => {
    if (maxXLabels !== undefined) return Math.max(1, Math.ceil((data.length - 1) / (maxXLabels - 1)));
    if (data.length <= 10) return 1;
    if (data.length <= 28) return 2;
    if (data.length <= 42) return 3;
    if (data.length <= 56) return 4;
    return 7;
  }, [data.length, maxXLabels]);
  const gridStyle = useMemo(
    () => ({ gridTemplateColumns: `repeat(${Math.max(data.length, 1)}, minmax(0, 1fr))` }),
    [data.length],
  );
  const positions = useChartPointTransition(points, showPlot);
  const positionsByKey = new Map(positions.map((point) => [point.key, point]));
  const activePosition = activePoint && (positionsByKey.get(activePoint.key) ?? activePoint);
  const curvedLine = curvedLinePath(positions);

  const scrubHandlers = useChartScrub(points, setActiveKey);

  return (
    <div {...motion} className={cn("rj-chart-surface", timeline && "space-y-3")}>
      {title && <AppHeading level={4} className={cn("italic", timeline && "text-sm")}>{title}</AppHeading>}
      {!showPlot ? (
        <div className={timeline ? "rounded-md border bg-background/80 p-3 text-sm text-muted-foreground" : "mt-4 flex min-h-36 items-center justify-center rounded-lg bg-muted/20 px-4 text-center text-sm text-muted-foreground"}>
          {empty}
        </div>
      ) : (
        <div className={title && !timeline ? "mt-4 space-y-2" : "space-y-2"}>
          <div className={cn("grid gap-2", timeline ? "grid-cols-[max-content_minmax(0,1fr)]" : "grid-cols-[3rem_1fr]")}>
            <div className={cn("flex h-44 flex-col justify-between text-[10px] text-muted-foreground", !timeline && "text-right")}>
              {yTicks.map((tick, index) => (
                <span key={`${tick}-${index}`}>{formatValue(tick)}</span>
              ))}
            </div>
            <div className="min-w-0">
              <div className="space-y-2 px-1">
                <div
                  className="relative h-44 w-full touch-none cursor-crosshair"
                  {...scrubHandlers}
                >
                  <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                    <div className="border-t border-border/70" />
                    <div className="border-t border-border/50" />
                    <div className="border-t border-border/70" />
                  </div>

                  {referenceLine && <ChartReferenceLine value={referenceLine.value} max={yAxisMax} animate />}
                  {activePosition && <ChartScrubGuide x={activePosition.x} y={activePosition.y} />}
                  {activePoint && activePosition && (
                    <ChartTooltip xPercent={activePosition.x} y={activePosition.y}>
                      {activePoint.label}: {activePoint.displayValue ?? formatValue(activePoint.value)}
                    </ChartTooltip>
                  )}

                  <svg
                    className="rj-chart-line absolute inset-0 z-[2] overflow-visible"
                    width="100%"
                    height={chartHeight}
                    viewBox={`0 0 100 ${chartHeight}`}
                    preserveAspectRatio="none"
                    role="img"
                    aria-label={ariaLabel}
                  >
                    <defs>
                      <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.34" />
                        <stop offset="70%" stopColor="var(--primary)" stopOpacity="0.1" />
                        <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {positions.length > 1 && (
                      <path d={`${curvedLine} L 100,${chartHeight} L 0,${chartHeight} Z`} fill={`url(#${gradientId})`} />
                    )}
                    <path
                      d={curvedLine}
                      fill="none"
                      stroke="var(--primary)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>

                  {points.map((point) => {
                    const position = positionsByKey.get(point.key) ?? point;
                    return (
                      <button
                        key={point.key}
                        type="button"
                        className="rj-chart-point absolute z-[3] flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                        style={{ left: `${position.x}%`, top: `${position.y}px`, animationDelay: `${point.x * 4}ms` }}
                        onFocus={(event) => {
                          if (event.currentTarget.matches(":focus-visible")) setActiveKey(point.key);
                        }}
                        onBlur={() => setActiveKey((key) => key === point.key ? null : key)}
                        aria-label={`${point.label}: ${point.displayValue ?? formatValue(point.value)}`}
                      >
                      </button>
                    );
                  })}
                </div>

                <div className={timeline ? "relative h-4 w-full" : "grid w-full gap-1"} style={timeline ? undefined : gridStyle}>
                  {data.map((point, index) => (
                    <span
                      key={`${point.key}-label`}
                      className={cn("min-w-0 text-[10px] leading-tight text-muted-foreground", timeline
                        ? "absolute w-max max-w-20 truncate"
                        : "break-words text-center")}
                      style={timeline ? {
                        left: `${points[index].x}%`,
                        transform: index === 0 ? undefined : index === data.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
                      } : undefined}
                    >
                      {point.mobileAxisLabel !== undefined ? <>
                        <span className="sm:hidden">{index % 2 === 0 ? point.mobileAxisLabel : ""}</span>
                        <span className="hidden sm:inline">{data.length <= 10 || index === 0 || index === data.length - 1 || index % labelStep === 0 ? point.label : ""}</span>
                      </> : (maxXLabels === undefined && data.length <= 10) ||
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
          {referenceLine && <ChartReferenceLegend label={referenceLine.label} />}
        </div>
      )}
    </div>
  );
}
