import { useId, useState, type ComponentProps, type ReactElement } from "react";
import { FormRadioOptions } from "@/components/redesign/FormRadioOptions";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useLocalToday } from "@/hooks/useLocalToday";
import { parseLocalDateOnly } from "@/lib/bookAnalytics";
import { formatMediumDate } from "@/lib/dateDisplay";
import { resolveGoalPeriod, validateGoalTarget, type GoalPeriod, type ReadingGoal } from "@/lib/readingCommitments";
import { saveReadingGoal } from "@/lib/readingCommitmentsStore";
import { CommitmentDialog, CommitmentForm } from "./CommitmentDialog";

const monthLabels = Array.from({ length: 12 }, (_, month) =>
  new Intl.DateTimeFormat(undefined, { month: "long" }).format(new Date(2000, month, 1)));

export function formatCommitmentDate(value: string) {
  const date = parseLocalDateOnly(value);
  return date ? formatMediumDate(date) : value;
}

export function GoalForm({ goal, actions }: { goal?: ReadingGoal; actions: ComponentProps<typeof CommitmentForm>["actions"] }) {
  const today = useLocalToday();
  const fieldId = useId();
  const start = goal?.start_date ?? today;
  const [period, setPeriod] = useState<GoalPeriod>(goal?.period ?? "year");
  const [year, setYear] = useState(start.slice(0, 4));
  const [month, setMonth] = useState(start.slice(5, 7));
  const [customStart, setCustomStart] = useState(start);
  const [customEnd, setCustomEnd] = useState(goal?.end_date ?? "");
  const [target, setTarget] = useState<"minimum" | "range">(goal?.stretch_books != null ? "range" : "minimum");
  const [minimum, setMinimum] = useState(goal ? String(goal.minimum_books) : "");
  const [stretch, setStretch] = useState(goal?.stretch_books != null ? String(goal.stretch_books) : "");
  const yearKey = /^\d{1,4}$/.test(year) ? year.padStart(4, "0") : "";
  const dates = resolveGoalPeriod(period, period === "year" ? yearKey : period === "month" ? `${yearKey}-${month}` : customStart, customEnd);

  async function save() {
    if (!dates) {
      throw new Error(period === "custom" ? "Choose a period of at least 29 calendar days." : "Choose a valid calendar period.");
    }
    const minimumBooks = Number(minimum);
    const stretchBooks = target === "range" ? Number(stretch) : null;
    if (!validateGoalTarget(minimumBooks, stretchBooks)) {
      throw new Error(target === "range"
        ? "Enter two positive whole numbers, with the stretch target higher than the minimum."
        : "Enter a positive whole number of books.");
    }
    await saveReadingGoal({ period, ...dates, minimum_books: minimumBooks, stretch_books: stretchBooks }, goal?.id);
  }

  return (
    <CommitmentForm actions={actions} onSave={save} submitLabel={goal ? "Save changes" : "Create goal"}>
      <div className="rj-form-options-box">
        <FormRadioOptions legend="Goal period" value={period} onChange={setPeriod}
          options={[{ value: "year", label: "Year" }, { value: "month", label: "Month" }, { value: "custom", label: "Custom" }]} />
        {period !== "custom" ? <div className={period === "month" ? "grid gap-3 sm:grid-cols-2" : undefined}>
          {period === "month" && <div className="grid min-w-0 gap-1.5 font-medium">
            <label htmlFor={`${fieldId}-month`}>Month</label>
            <NativeSelect id={`${fieldId}-month`} className="w-full" value={month} onChange={event => setMonth(event.target.value)}>
              {monthLabels.map((label, index) => <option key={label} value={String(index + 1).padStart(2, "0")}>{label}</option>)}
            </NativeSelect>
          </div>}
          <label className="grid min-w-0 gap-1.5 font-medium">
            Year
            <Input type="number" className="min-w-0 bg-surface" inputMode="numeric" min="1" max="9999" step="1" required value={year}
              onChange={event => setYear(event.target.value)} />
          </label>
        </div> : <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1.5 font-medium">
            Start date
            <Input type="date" className="min-w-0 bg-surface" required value={customStart} onChange={event => setCustomStart(event.target.value)} />
          </label>
          <label className="grid min-w-0 gap-1.5 font-medium">
            End date
            <Input type="date" className="min-w-0 bg-surface" required value={customEnd} onChange={event => setCustomEnd(event.target.value)} />
          </label>
        </div>}
        <p className="text-muted-foreground" aria-live="polite">
          {dates
            ? `${formatCommitmentDate(dates.start_date)} – ${formatCommitmentDate(dates.end_date)}`
            : period === "custom" ? "Choose at least 29 calendar days, including both dates." : "Enter a valid calendar period."}
        </p>
      </div>
      <div className="rj-form-options-box">
        <FormRadioOptions legend="Target" value={target} onChange={setTarget}
          options={[{ value: "minimum", label: "At least" }, { value: "range", label: "Range" }]} />
        <div className={target === "range" ? "grid gap-3 sm:grid-cols-2" : undefined}>
          <label className="grid min-w-0 gap-1.5 font-medium">
            {target === "range" ? "Minimum books" : "Books to finish"}
            <Input type="number" className="min-w-0 bg-surface" inputMode="numeric" min="1" max="2147483647" step="1" required
              value={minimum} onChange={event => setMinimum(event.target.value)} />
          </label>
          {target === "range" && <label className="grid min-w-0 gap-1.5 font-medium">
            Stretch target
            <Input type="number" className="min-w-0 bg-surface" inputMode="numeric" min="1" max="2147483647" step="1" required
              value={stretch} onChange={event => setStretch(event.target.value)} />
          </label>}
        </div>
      </div>
    </CommitmentForm>
  );
}

export function GoalDialog({ trigger }: { trigger: ReactElement }) {
  return (
    <CommitmentDialog trigger={trigger} title="Add goal"
      description="Choose when and how many books you want to finish.">
      {actions => <GoalForm actions={actions} />}
    </CommitmentDialog>
  );
}
