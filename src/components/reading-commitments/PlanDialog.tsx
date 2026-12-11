import { useId, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { BookSearchPicker } from "@/components/BookSearchPicker";
import { FormRadioOptions } from "@/components/redesign/FormRadioOptions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useAuth } from "@/context/AuthContext";
import { useBooksContext } from "@/context/BooksContext";
import { useLocalToday } from "@/hooks/useLocalToday";
import { parseLocalDateOnly } from "@/lib/bookAnalytics";
import { formatPointPlanPace } from "@/lib/readingCommitmentCards";
import { getPointPlanProgress, isPlanEligible, isPointPlanEligible, isStartPlanEligible, type PlanMode, type PointTarget, type ReadingPlan, type ReadingPlanDates, type ReadingPlanSelection } from "@/lib/readingCommitments";
import { createReadingPlan, updateReadingPlan } from "@/lib/readingCommitmentsStore";
import { sortSeriesBooks } from "@/lib/seriesDetails";
import { getTodayLocalDate } from "@/lib/utils";
import type { Book, Series } from "@/types";
import { CommitmentDialog, CommitmentForm, type CommitmentDialogLaunch, type DialogActions } from "./CommitmentDialog";

type PlanFormProps = {
  books?: readonly Book[];
  book?: Book;
  series?: readonly Pick<Series, "id" | "name">[];
  initialSeries?: Pick<Series, "id" | "name">;
  plan?: ReadingPlan;
  onSaved?: () => void;
};

function PlanForm({ books = [], book, series = [], initialSeries, plan, onSaved, actions }: PlanFormProps & {
  actions: DialogActions;
}) {
  const today = useLocalToday();
  const fieldId = useId();
  const [mode, setMode] = useState<PlanMode>(plan?.target_unit ? "point" : plan?.target_start_date ? "start" : "finish");
  const [dates, setDates] = useState({ finish: plan?.deadline ?? today, start: plan?.target_start_date ?? today });
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [kind, setKind] = useState<"book" | "series">(initialSeries || plan?.series_id ? "series" : "book");
  const [seriesId, setSeriesId] = useState(initialSeries?.id ?? plan?.series_id ?? "");
  const [volumeIds, setVolumeIds] = useState<ReadonlySet<string>>(() => new Set(plan?.volume_ids));
  const [unit, setUnit] = useState<PointTarget["target_unit"]>(plan?.target_unit ?? "page");
  const [targetValue, setTargetValue] = useState(plan?.target_value?.toString() ?? "");
  const singleBook = mode === "point" || kind === "book";
  const isEligible = mode === "start" ? isStartPlanEligible : isPlanEligible;
  const eligible = books.filter(mode === "point" ? isPointPlanEligible : isEligible);
  const eligibleSeriesIds = new Set(eligible.map(item => item.series_id));
  const eligibleSeries = series.filter(item => eligibleSeriesIds.has(item.id));
  const savedVolumes = plan?.volume_ids ?? [];
  const booksById = new Map(books.map(item => [item.id, item]));
  // Keep the saved order for retained slots and append new volumes in series order.
  const availableVolumeIds = [...new Set([
    ...savedVolumes,
    ...sortSeriesBooks(eligible.filter(item => item.series_id === seriesId)).map(item => item.id),
  ])];
  const selectedVolumes = availableVolumeIds.filter(id => volumeIds.has(id));
  const bookEntry = (item: Book, title = item.title) => ({
    id: item.id,
    title,
    author: item.authors.join(", "),
    cover: item.cover_url,
    status: item.status,
  });
  const entries = singleBook ? eligible.map(item => bookEntry(item)) : availableVolumeIds.map(id => {
    const item = booksById.get(id);
    if (!item) return { id, title: "Unavailable volume", author: "" };
    return bookEntry(item, item.volume_number == null ? item.title : `Volume ${item.volume_number}: ${item.title}`);
  });
  const selectableBooks = mode === "point" ? books : eligible;
  const selected = book ?? selectableBooks.find(item => item.id === selectedId && isEligible(item));
  const dateKey = mode === "start" ? "start" : "finish";
  const date = dates[dateKey];
  const savedDate = plan?.deadline ?? plan?.target_start_date;
  const dateLabel = mode === "start" ? "Start date" : "Deadline";
  const fixedBookUnavailable = Boolean(!plan && book && !isEligible(book));
  const target: PointTarget | undefined = mode === "point"
    ? { target_unit: unit, target_value: Number(targetValue) }
    : undefined;
  const targetChanged = target !== undefined && (target.target_unit !== plan?.target_unit || target.target_value !== plan?.target_value);
  const pointProgress = target && getPointPlanProgress(target, selected, date, today);
  const missingTotal = pointProgress?.issue === "missing-total";
  let pointError: string | undefined;
  if (pointProgress?.issue === "unavailable" && plan) {
    pointError = "Book unavailable. Return it to your library to edit the target.";
  } else if (missingTotal) {
    pointError = "Add a total page count for this book to see the daily pace.";
  } else if (pointProgress?.issue === "out-of-range" && targetValue) {
    pointError = unit === "page" ? `Choose a whole page number from 1 to ${selected?.total_pages}.` : "Choose a whole percentage from 1 to 100.";
  } else if (pointProgress?.status === "reached" && targetChanged) {
    pointError = "Choose a target ahead of your current page.";
  }
  const showPointPreview = pointProgress && !pointProgress.issue && !pointError && targetValue
    && parseLocalDateOnly(date) && (date >= today || date === savedDate);

  function changeMode(next: PlanMode) {
    setMode(next);
    if (next === "point") return;
    const nextEligible = next === "start" ? isStartPlanEligible : isPlanEligible;
    const volumesForMode = books.filter(item => item.series_id === seriesId && nextEligible(item));
    const nextIds = new Set(volumesForMode.map(item => item.id));
    setVolumeIds(current => new Set([...current].filter(id => nextIds.has(id))));
    if (!initialSeries && !volumesForMode.length) setSeriesId("");
  }

  function toggleVolume(id: string, checked: boolean) {
    setVolumeIds(current => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function save() {
    if (!parseLocalDateOnly(date) || (date !== savedDate && date < getTodayLocalDate())) {
      throw new Error(`Choose a ${dateLabel.toLowerCase()} of today or later.`);
    }
    const dates: ReadingPlanDates = mode === "start" ? { target_start_date: date, deadline: null } : { deadline: date, target_start_date: null };
    if (targetChanged && (!targetValue || pointError || pointProgress?.issue)) {
      throw new Error(pointError ?? "Choose a valid target for this book.");
    }
    if (plan) {
      const volumesChanged = plan.series_id !== null &&
        (selectedVolumes.length !== savedVolumes.length || selectedVolumes.some((id, index) => id !== savedVolumes[index]));
      await updateReadingPlan(plan.id, dates, {
        volumeIds: volumesChanged ? selectedVolumes : undefined,
        target: targetChanged ? target : undefined,
      });
      return;
    }
    let selection: ReadingPlanSelection;
    if (!singleBook) {
      if (!seriesId || !selectedVolumes.length) {
        throw new Error(mode === "start" ? "Choose one or more volumes you haven’t started yet." : "Choose one or more unfinished volumes from this series.");
      }
      selection = { book_id: null, series_id: seriesId, volume_ids: selectedVolumes };
    } else {
      if (!selected || fixedBookUnavailable) {
        throw new Error(mode === "start" ? "Choose a library book you haven’t started yet." : "Choose an unfinished book from your library.");
      }
      selection = { book_id: selected.id, series_id: null, volume_ids: null };
    }
    await createReadingPlan(dates, selection, target);
    onSaved?.();
  }

  return (
    <CommitmentForm actions={actions} onSave={save} submitLabel={plan ? "Save changes" : "Create plan"}
      submitDisabled={fixedBookUnavailable || (!singleBook ? !selectedVolumes.length : !plan && (!selected || missingTotal))}>
      <div className="rj-form-options-box">
        {!plan && <FormRadioOptions legend="Plan to" value={mode} onChange={changeMode}
          options={[
            { value: "finish", label: "Finish reading" }, { value: "start", label: "Start reading" },
            ...(!initialSeries ? [{ value: "point" as const, label: "Reach a point" }] : []),
          ]} />}
        <label className="grid min-w-0 gap-1.5 font-medium">
          {dateLabel}
          <Input type="date" className="min-w-0 bg-[var(--surface)]" min={date === savedDate && date < today ? date : today} required value={date} onChange={event => {
            const value = event.target.value;
            setDates(current => ({ ...current, [dateKey]: value }));
          }} />
        </label>
      </div>
      {!book && (!plan || !singleBook) && <div className={plan ? undefined : "rj-form-options-box"}>
        {!plan && !initialSeries && mode !== "point" && <FormRadioOptions legend="Plan type" value={kind}
          onChange={next => {
            setKind(next);
            setQuery("");
          }}
          options={[{ value: "book", label: "Book" }, { value: "series", label: "Series" }]} />}
        {singleBook && <fieldset className="min-w-0 space-y-2">
          <legend className="mb-1.5 font-medium">Book</legend>
          {mode === "start" && !entries.length
            ? <p className="text-muted-foreground">No library books are waiting to be started.</p>
            : mode === "point" && !entries.length
              ? <p className="text-muted-foreground">No unfinished library books have a total page count. Add one to a book to make a plan.</p>
            : <BookSearchPicker books={entries} selected={new Set(selected ? [selected.id] : [])} query={query}
              onQueryChange={setQuery} onToggle={(id, checked) => { if (checked) setSelectedId(id); }} single />}
          {selected && <p className="break-words text-sm text-muted-foreground">Selected book: {selected.title}</p>}
        </fieldset>}
        {!singleBook && <div className="space-y-3">
          {initialSeries && <p className="break-words font-medium">{initialSeries.name}</p>}
          {!initialSeries && !plan && (eligibleSeries.length > 0
            ? <div className="grid gap-1.5 font-medium">
              <label htmlFor={`${fieldId}-series`}>Series</label>
              <NativeSelect id={`${fieldId}-series`} className="w-full" value={seriesId} onChange={event => {
                setSeriesId(event.target.value);
                setVolumeIds(new Set());
                setQuery("");
              }}>
                <option value="">Select a series</option>
                {eligibleSeries.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </NativeSelect>
            </div>
            : <p className="text-muted-foreground">{mode === "start"
              ? "None of your series have library volumes waiting to be started."
              : "None of your series have unfinished library volumes to plan."}</p>)}
          {seriesId && <fieldset className="min-w-0 space-y-2">
            <legend className="mb-1.5 font-medium">Volumes</legend>
            {entries.length > 0
              ? <BookSearchPicker books={entries} selected={new Set(selectedVolumes)} query={query}
                onQueryChange={setQuery} onToggle={toggleVolume} preserveOrder />
              : <p className="text-muted-foreground">{mode === "start"
                ? "This series has no library volumes waiting to be started."
                : "This series has no unfinished library volumes to plan."}</p>}
            {selectedVolumes.length > 0 && <p className="text-sm text-muted-foreground" aria-live="polite">
              {selectedVolumes.length} {selectedVolumes.length === 1 ? "volume" : "volumes"} selected
            </p>}
          </fieldset>}
          {mode === "start" && entries.length > 0 && <p className="text-sm text-muted-foreground">
            The plan is complete when you start any selected volume.
          </p>}
        </div>}
      </div>}
      {book && <p className="break-words font-medium">{book.title}</p>}
      {fixedBookUnavailable && <p className="text-sm text-muted-foreground">Choose a book you haven’t started yet for a start plan.</p>}
      {target && <div className="rj-form-options-box">
        <FormRadioOptions legend="Target unit" value={unit} onChange={next => {
          setUnit(next);
          setTargetValue(plan?.target_unit === next ? String(plan.target_value) : "");
        }} options={[{ value: "page", label: "Page" }, { value: "percentage", label: "Percentage" }]} />
        <label className="grid min-w-0 gap-1.5 font-medium">
          {unit === "page" ? "Target page" : "Target percentage"}
          <Input type="number" inputMode="numeric" step={1} required value={targetValue}
            className="min-w-0 bg-[var(--surface)]" aria-describedby={`${fieldId}-point-preview`}
            aria-invalid={Boolean(targetChanged && pointError && targetValue && !missingTotal)}
            onChange={event => setTargetValue(event.target.value)} />
        </label>
        <div id={`${fieldId}-point-preview`} aria-live="polite" className="space-y-1 text-sm">
          {pointError && <p>{pointError}</p>}
          {showPointPreview && <>
            {unit === "percentage" && <p>Equivalent to page {pointProgress.targetPage}</p>}
            <p>{pointProgress.status === "reached" ? "Target reached" : formatPointPlanPace(pointProgress)}</p>
          </>}
        </div>
      </div>}
    </CommitmentForm>
  );
}

export function PlanEditor({ plan, actions }: { plan: ReadingPlan; actions: DialogActions }) {
  return plan.series_id || plan.target_unit ? <LibraryPlanEditor plan={plan} actions={actions} /> : <PlanForm plan={plan} actions={actions} />;
}

function LibraryPlanEditor({ plan, actions }: { plan: ReadingPlan; actions: DialogActions }) {
  const { user } = useAuth();
  const { books, wishlistBooks, loading, error, reload } = useBooksContext();

  if (loading) return <p role="status">Loading your library…</p>;
  if (error) return <div className="space-y-3">
    <p role="alert">Couldn’t load your library.</p>
    <Button type="button" variant="outline" onClick={() => void reload()}>Retry</Button>
  </div>;

  const ownedBooks = [...books, ...wishlistBooks].filter(item => item.user_id === user?.id);
  const book = plan.book_id ? ownedBooks.find(item => item.id === plan.book_id && item.status !== "Wishlist") : undefined;
  return <PlanForm plan={plan} actions={actions} book={book} books={ownedBooks} />;
}

export function PlanDialog({ books, book, series, initialSeries, onSaved, ...launch }: Omit<PlanFormProps, "plan"> & CommitmentDialogLaunch) {
  const description = initialSeries ? "Choose when to start or finish selected volumes."
      : book ? "Choose when to start, finish, or reach a point in this book."
        : "Set a date to start or finish a book or series, or to reach a point in a book.";
  return (
    <CommitmentDialog {...launch} title="Add plan"
      description={description}>
      {actions => <PlanForm books={books} book={book} series={series} initialSeries={initialSeries} onSaved={onSaved} actions={actions} />}
    </CommitmentDialog>
  );
}

export function DetailAddPlan(props: Pick<PlanFormProps, "book" | "books" | "initialSeries" | "onSaved">) {
  return <PlanDialog {...props} trigger={
    <Button type="button" variant="outline" className="rj-detail-add-plan" aria-label="Add plan" title="Add plan">
      <CalendarPlus aria-hidden="true" />
      <span>Add plan</span>
    </Button>
  } />;
}
