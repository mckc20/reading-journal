import { useEffect, useRef, useState, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { BookProgress } from "@/components/reading-journal/BookProgress";
import { BookShelf, GoalCard, GoalProgressRing, PlanCard } from "@/components/redesign/HomeCards";
import { ProgressBookSummary } from "@/components/redesign/ProgressFields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { formatPointPlanPace, getGoalCardData, type getPlanCards } from "@/lib/readingCommitmentCards";
import { getGoalFinishedBooks, type getGoalProgress, type ReadingGoal } from "@/lib/readingCommitments";
import { deleteReadingCommitment } from "@/lib/readingCommitmentsStore";
import type { Book } from "@/types";
import { CommitmentForm, type DialogActions } from "./CommitmentDialog";
import { formatCommitmentDate, GoalForm } from "./GoalDialog";
import { PlanEditor } from "./PlanDialog";

type DetailLinkHandler = (event: MouseEvent<HTMLAnchorElement>, path: string) => void;
type View = "details" | "edit" | "remove";
function CommitmentDetailsDialog({ trigger, id, kind, title, description, editLabel, editDescription = title, edit, children, focusAfterRemove }: {
  trigger: ReactElement;
  id: string;
  kind: "goal" | "plan";
  title: string;
  description: string;
  editLabel: string;
  editDescription?: string;
  edit: (actions: DialogActions) => ReactNode;
  children: (openDetails: DetailLinkHandler) => ReactNode;
  focusAfterRemove: () => void;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("details");
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const navigateAfterClose = useRef<string | null>(null);
  const removed = useRef(false);

  useEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true });
  }, [open, view]);

  const actions: DialogActions = {
    saving,
    setSaving,
    close: () => setView("details"),
    success: () => {
      if (view === "remove") {
        removed.current = true;
        setOpen(false);
      } else {
        setView("details");
      }
    },
  };

  function openDetails(event: MouseEvent<HTMLAnchorElement>, path: string) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigateAfterClose.current = pathname === path ? null : path;
    setOpen(false);
  }

  const showingDetails = view === "details";
  const planDetails = kind === "plan" && showingDetails;
  const removeLabel = `Remove ${kind}`;

  return (
    <Dialog open={open} onOpenChange={next => {
      if (saving) return;
      if (next) {
        setView("details");
        removed.current = false;
      }
      setOpen(next);
    }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={planDetails ? "rj-progress-dialog grid-cols-1" : "grid-cols-1 sm:max-w-lg"}
        closeDisabled={saving}
        closeActions={showingDetails && <>
          <Button type="button" variant="ghost" size="icon" aria-label={editLabel} title={editLabel} onClick={() => setView("edit")}>
            <Pencil aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label={removeLabel} title={removeLabel}
            className="text-destructive hover:text-destructive" onClick={() => setView("remove")}>
            <Trash2 aria-hidden="true" />
          </Button>
        </>}
        onOpenAutoFocus={event => {
          event.preventDefault();
          heading.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={event => {
          const path = navigateAfterClose.current;
          navigateAfterClose.current = null;
          if (path) {
            event.preventDefault();
            queueMicrotask(() => void navigate(path));
          } else if (removed.current) {
            event.preventDefault();
            focusAfterRemove();
          }
        }}>
        <DialogHeader className={showingDetails ? "pr-28" : undefined}>
          <DialogTitle ref={heading} tabIndex={-1} className="break-words font-sans outline-none">
            {view === "details" ? title : view === "edit" ? editLabel : `Remove ${kind}?`}
          </DialogTitle>
          <DialogDescription className={planDetails ? "sr-only" : undefined}>
            {view === "details" ? description : view === "edit" ? editDescription : `This will remove the ${kind} from Goals & Plans.`}
          </DialogDescription>
        </DialogHeader>
        {showingDetails ? children(openDetails) : view === "edit" ? edit(actions) : (
          <CommitmentForm actions={actions} onSave={() => deleteReadingCommitment(kind, id)}
            submitLabel={removeLabel} destructive />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CommitmentDates({ dates }: { dates: readonly (readonly [string, string])[] }) {
  return (
    <dl className="space-y-3">
      {dates.map(([label, date]) => <div key={label} className="min-w-0">
        <dt className="text-muted-foreground">{label}</dt>
        <dd><time dateTime={date}>{formatCommitmentDate(date)}</time></dd>
      </div>)}
    </dl>
  );
}

function detailLink(to: string, openDetails: DetailLinkHandler) {
  return { to, onClick: (event: MouseEvent<HTMLAnchorElement>) => openDetails(event, to) };
}

function GoalBooks({ goal, books, today, openDetails }: {
  goal: ReadingGoal; books: readonly Book[]; today: string; openDetails: DetailLinkHandler;
}) {
  const finished = getGoalFinishedBooks(goal, books, today)
    .sort((a, b) => (b.date_finished ?? "").localeCompare(a.date_finished ?? ""));
  return <section className="space-y-2">
    <h3 className="font-medium">Books that count toward this goal</h3>
    {finished.length ? <BookShelf label="Books that count toward this goal" showStatus={false}
      books={finished.map(book => ({ id: book.id, title: book.title, author: book.authors.join(", "), cover: book.cover_url }))}
      bookLink={book => detailLink(`/books/${book.id}`, openDetails)} />
      : <p className="text-muted-foreground">No books have counted toward this goal yet.</p>}
  </section>;
}

export function GoalDetailsCard({ goal, progress, books, today, focusAfterRemove }: {
  goal: ReadingGoal;
  progress: ReturnType<typeof getGoalProgress>;
  books: readonly Book[];
  today: string;
  focusAfterRemove: () => void;
}) {
  const card = getGoalCardData(goal, progress.finished);
  const target = goal.stretch_books === null ? goal.minimum_books : `${goal.minimum_books}–${goal.stretch_books}`;
  const ringTarget = goal.stretch_books ?? goal.minimum_books;
  const progressText = `${progress.finished} of ${target} ${target === 1 ? "book" : "books"} finished`;
  const result = progress.stretchReached ? "Stretch target reached" : progress.met ? "Goal met" : "Goal not met";
  const phase = progress.phase === "upcoming" ? "Upcoming" : progress.phase === "active" ? "Active" : "Ended";
  const status = (progress.met || progress.phase === "past") ? `${phase} · ${result}` : phase;

  return (
    <CommitmentDetailsDialog
      trigger={<GoalCard goal={card} aria-description={status} />}
      kind="goal" id={goal.id} title="Reading goal"
      description={card.periodLabel} editLabel="Edit goal" edit={actions => <GoalForm goal={goal} actions={actions} />}
      focusAfterRemove={focusAfterRemove}>
      {openDetails => <>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
          <div className="min-w-0 space-y-3">
            <CommitmentDates dates={[["Start date", goal.start_date], ["End date", goal.end_date]]} />
            <p className="text-muted-foreground">{status}</p>
          </div>
          <div role="progressbar" aria-label="Goal progress" aria-valuemin={0} aria-valuemax={ringTarget}
            aria-valuenow={Math.min(progress.finished, ringTarget)} aria-valuetext={progressText}>
            <GoalProgressRing className="size-32 [--rj-commitment-ring-progress:#a76b20] dark:[--rj-commitment-ring-progress:#eac982] sm:size-40"
              completed={progress.finished} target={ringTarget} />
          </div>
        </div>
        <GoalBooks goal={goal} books={books} today={today} openDetails={openDetails} />
      </>}
    </CommitmentDetailsDialog>
  );
}

function PlanReadingSummary({ item, name, scheduleSummary, targetLabel, pointStatus, pointIssue, openDetails }: {
  item: ReturnType<typeof getPlanCards>[number];
  name: string;
  scheduleSummary?: string;
  targetLabel?: string;
  pointStatus?: string;
  pointIssue?: string;
  openDetails: DetailLinkHandler;
}) {
  const { plan, selection, title, cover, finish, start, point, date } = item;
  const isSeries = plan.series_id !== null;
  const subject = isSeries ? "series" : "book";
  const book = isSeries || point?.issue === "unavailable" ? undefined : selection[0];
  const detailPath = book ? `/books/${book.id}` : plan.series_id && title ? `/series/${plan.series_id}` : null;
  const currentPage = !point && book?.status === "Finished" ? book.total_pages ?? book.current_page : book?.current_page;
  const facts = [
    { label: "Plan created", value: <time dateTime={plan.start_date}>{formatCommitmentDate(plan.start_date)}</time> },
    { label: start ? "Planned start" : "Deadline", value: <time dateTime={date}>{formatCommitmentDate(date)}</time> },
  ];
  if (targetLabel) facts.push({ label: "Target", value: <span>{targetLabel}</span> });
  if (!point && book?.status === "Finished" && book.date_finished) {
    facts.push({ label: "Finished", value: <time dateTime={book.date_finished}>{formatCommitmentDate(book.date_finished)}</time> });
  }

  return (
    <div className="rj-plan-reading-summary">
      <ProgressBookSummary book={{
        id: book?.id ?? plan.id,
        title: name,
        author: "",
        cover: isSeries ? selection.find(volume => volume?.cover_url)?.cover_url ?? cover : cover,
        currentPage: currentPage ?? 0,
        totalPages: book?.total_pages,
      }} titleLink={detailPath && <Link {...detailLink(detailPath, openDetails)} className={planDetailLinkClass}>{name}</Link>}
      eyebrow={point ? "Reach a point" : `${start ? "Start reading" : "Planned to finish"} the ${subject}`} facts={facts} showPages={false}>
        {start && <div className="mt-3">
          <Badge variant={start.actualStart ? "secondary" : "outline"} className="normal-case tracking-normal">
            {start.actualStart ? "Done" : "Not done"}
          </Badge>
        </div>}
      </ProgressBookSummary>
      {point && <section aria-label="Plan progress" className="mt-4 space-y-2 rounded-xl border border-border bg-muted/50 p-3 text-xs">
        {pointStatus && <p className="font-medium">{pointStatus}</p>}
        {scheduleSummary && <p>{scheduleSummary}</p>}
        {pointIssue && <p>{pointIssue}</p>}
        {book && <BookProgress currentPage={currentPage} totalPages={book.total_pages} />}
      </section>}
      {finish && <section aria-label="Plan progress" className="mt-4 space-y-2 rounded-xl border border-border bg-muted/50 p-3 text-xs">
        {scheduleSummary && <p className="font-medium">{scheduleSummary}</p>}
        {finish.status === "overdue" && <p>Overdue</p>}
        {finish.status === "on-time" && <p>Finished on time</p>}
        {finish.status === "late" && <p>Finished late</p>}
        {isSeries && <>
          <p>{finish.finishedVolumes} of {selection.length} {selection.length === 1 ? "volume" : "volumes"} finished</p>
          <Progress aria-label="Series progress" value={finish.finishedVolumes} max={selection.length} />
        </>}
        {book && <BookProgress currentPage={currentPage} totalPages={book.total_pages} />}
        {finish.invalidFinishBooks.map(volume => <p key={volume.id}>Check finish date for {volume.title}.</p>)}
        {finish.missingPageBooks.map(volume => <p key={volume.id} className="text-muted-foreground">
          Add a page count for {volume.title} to see the daily pace.
        </p>)}
      </section>}
    </div>
  );
}

const planDetailLinkClass = "rounded underline decoration-muted-foreground/45 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function PlanDetailsCard({ item, focusAfterRemove, compact }: {
  item: ReturnType<typeof getPlanCards>[number];
  focusAfterRemove: () => void;
  compact?: boolean;
}) {
  const { plan, selection, title, cover, finish, start, point, date, completed, past, overdue } = item;
  const isSeries = plan.series_id !== null;
  const name = title ?? (isSeries ? "Series unavailable" : "Book unavailable");
  const status = completed ? "Completed plan" : overdue ? "Overdue plan" : past ? "Past plan" : undefined;
  const targetLabel = plan.target_unit === "page" ? `page ${plan.target_value}`
    : plan.target_unit === "percentage" ? `${plan.target_value}%${point?.targetPage != null ? ` (page ${point.targetPage})` : ""}`
      : undefined;
  const pointStatus = point?.status === "reached" ? "Target reached" : point?.status === "overdue" ? "Overdue" : undefined;
  const pointIssue = point?.issue === "missing-total" ? "Add a total page count for this book to see the daily pace."
    : point?.issue === "out-of-range" ? "Edit the target to fit the book’s current total pages."
      : point?.issue === "unavailable" ? "This book is unavailable in your library." : undefined;
  const scheduleSummary = point ? formatPointPlanPace(point) : finish?.status === "active"
    ? `${finish.daysLeft} ${finish.daysLeft === 1 ? "day" : "days"} left${finish.pace === null ? "" : ` · ${finish.pace} pages/day`}`
    : undefined;
  return (
    <CommitmentDetailsDialog
      trigger={<PlanCard book={{ title: name, cover }} date={date} kind={start ? "start" : "finish"}
        completed={completed} compact={compact} compactSummary={scheduleSummary ?? pointIssue}
        targetLabel={targetLabel} statusLabel={pointStatus} aria-description={pointStatus ? undefined : status} />}
      kind="plan" id={plan.id} title="Reading plan" description={name}
      editLabel="Edit plan" editDescription={name} edit={actions => <PlanEditor plan={plan} actions={actions} />}
      focusAfterRemove={focusAfterRemove}>
      {openDetails => <>
        <PlanReadingSummary item={item} name={name} scheduleSummary={scheduleSummary} targetLabel={targetLabel}
          pointStatus={pointStatus} pointIssue={pointIssue} openDetails={openDetails} />
        {isSeries && <section className="space-y-2">
          <h3 className="font-medium">Selected volumes</h3>
          <ul className="max-h-40 divide-y overflow-y-auto overscroll-contain">
            {selection.map((book, index) => <li key={plan.volume_ids?.[index]} className="break-words py-2">
              {book ? <Link {...detailLink(`/books/${book.id}`, openDetails)} className={planDetailLinkClass}>{book.title}</Link>
                : <span className="text-muted-foreground">Unavailable volume</span>}
            </li>)}
          </ul>
        </section>}
      </>}
    </CommitmentDetailsDialog>
  );
}
