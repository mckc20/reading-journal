import { useId, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ChartSection({ title, action, children }: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section className="min-w-0 space-y-3" aria-labelledby={titleId}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={titleId} className="font-[family-name:var(--font-body)] text-sm font-medium italic">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ChartYearNavigation({ year, earliestYear, currentYear, onChange }: {
  year: number;
  earliestYear: number;
  currentYear: number;
  onChange: (year: number) => void;
}) {
  return (
    <ChartPeriodNavigation
      label={year}
      period="year"
      onPrevious={year > earliestYear ? () => onChange(year - 1) : undefined}
      onNext={year < currentYear ? () => onChange(year + 1) : undefined}
    />
  );
}

export function ChartPeriodNavigation({ label, period, onPrevious, onNext }: {
  label: ReactNode;
  period: "week" | "month" | "year";
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  return (
    <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
      <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-foreground" aria-label={`Show previous ${period}`} disabled={!onPrevious} onClick={onPrevious}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-foreground" aria-label={`Show next ${period}`} disabled={!onNext} onClick={onNext}>
        <ChevronRight className="h-4 w-4" />
      </Button>
      <span aria-live="polite">{label}</span>
    </div>
  );
}
