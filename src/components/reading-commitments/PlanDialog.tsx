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
import { isPlanEligible, isStartPlanEligible, type PlanMode, type ReadingPlan, type ReadingPlanDates, type ReadingPlanSelection } from "@/lib/readingCommitments";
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
  const [mode, setMode] = useState<PlanMode>(plan?.target_start_date ? "start" : "finish");
  const [dates, setDates] = useState({ finish: plan?.deadline ?? today, start: plan?.target_start_date ?? today });
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [kind, setKind] = useState<"book" | "series">(initialSeries || plan?.series_id ? "series" : "book");
  const [seriesId, setSeriesId] = useState(initialSeries?.id ?? plan?.series_id ?? "");
  const [volumeIds, setVolumeIds] = useState<ReadonlySet<string>>(() => new Set(plan?.volume_ids));
  const isEligible = mode === "start" ? isStartPlanEligible : isPlanEligible;
  const eligible = books.filter(isEligible);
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
  const entries = kind === "book" ? eligible.map(item => bookEntry(item)) : availableVolumeIds.map(id => {
    const item = booksById.get(id);
    if (!item) return { id, title: "Unavailable volume", author: "" };
    return bookEntry(item, item.volume_number == null ? item.title : `Volume ${item.volume_number}: ${item.title}`);
  });
  const selected = book ?? eligible.find(item => item.id === selectedId);
  const date = dates[mode];
  const savedDate = plan?.deadline ?? plan?.target_start_date;
  const dateLabel = mode === "start" ? "Start date" : "Deadline";
  const fixedBookUnavailable = Boolean(book && !isEligible(book));

  function changeMode(next: PlanMode) {
    setMode(next);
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
    if (plan) {
      const volumesChanged = plan.series_id !== null &&
        (selectedVolumes.length !== savedVolumes.length || selectedVolumes.some((id, index) => id !== savedVolumes[index]));
      await updateReadingPlan(plan.id, dates, volumesChanged ? selectedVolumes : undefined);
      return;
    }
    let selection: ReadingPlanSelection;
    if (kind === "series") {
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
    await createReadingPlan(dates, selection);
    onSaved?.();
  }

  return (
    <CommitmentForm actions={actions} onSave={save} submitLabel={plan ? "Save changes" : "Create plan"}
      submitDisabled={fixedBookUnavailable || (kind === "series" ? !selectedVolumes.length : !plan && !selected)}>
      <div className="rj-form-options-box">
        {!plan && <FormRadioOptions legend="Plan to" value={mode} onChange={changeMode}
          options={[{ value: "finish", label: "Finish reading" }, { value: "start", label: "Start reading" }]} />}
        <label className="grid min-w-0 gap-1.5 font-medium">
          {dateLabel}
          <Input type="date" className="min-w-0 bg-[var(--surface)]" min={date === savedDate && date < today ? date : today} required value={date} onChange={event => {
            const value = event.target.value;
            setDates(current => ({ ...current, [mode]: value }));
          }} />
        </label>
      </div>
      {!book && (!plan || kind === "series") && <div className={plan ? undefined : "rj-form-options-box"}>
        {!plan && !initialSeries && <FormRadioOptions legend="Plan type" value={kind}
          onChange={next => {
            setKind(next);
            setQuery("");
          }}
          options={[{ value: "book", label: "Book" }, { value: "series", label: "Series" }]} />}
        {kind === "book" && <fieldset className="min-w-0 space-y-2">
          <legend className="mb-1.5 font-medium">Book</legend>
          {mode === "start" && !entries.length
            ? <p className="text-muted-foreground">No library books are waiting to be started.</p>
            : <BookSearchPicker books={entries} selected={new Set(selected ? [selected.id] : [])} query={query}
              onQueryChange={setQuery} onToggle={(id, checked) => { if (checked) setSelectedId(id); }} single />}
          {selected && <p className="break-words text-sm text-muted-foreground">Selected book: {selected.title}</p>}
        </fieldset>}
        {kind === "series" && <div className="space-y-3">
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
    </CommitmentForm>
  );
}

export function PlanEditor({ plan, actions }: { plan: ReadingPlan; actions: DialogActions }) {
  return plan.series_id ? <SeriesPlanEditor plan={plan} actions={actions} /> : <PlanForm plan={plan} actions={actions} />;
}

function SeriesPlanEditor({ plan, actions }: { plan: ReadingPlan; actions: DialogActions }) {
  const { user } = useAuth();
  const { books, wishlistBooks, loading, error, reload } = useBooksContext();

  if (loading) return <p role="status">Loading your library…</p>;
  if (error) return <div className="space-y-3">
    <p role="alert">Couldn’t load your library.</p>
    <Button type="button" variant="outline" onClick={() => void reload()}>Retry</Button>
  </div>;

  const ownedBooks = [...books, ...wishlistBooks].filter(item => item.user_id === user?.id);
  return <PlanForm plan={plan} actions={actions} books={ownedBooks} />;
}

export function PlanDialog({ books, book, series, initialSeries, onSaved, ...launch }: Omit<PlanFormProps, "plan"> & CommitmentDialogLaunch) {
  const description = initialSeries ? "Choose when to start or finish selected volumes."
      : book ? "Choose when to start or finish this book."
        : "Choose a book or series volumes and set a date to start or finish.";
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
