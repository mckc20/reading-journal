import { PageHeader } from "@/components/design/PageHeader";
import { useMemo, useRef, type ReactNode } from "react";
import LoadingIndicator from "@/components/LoadingIndicator";
import { GoalDetailsCard, PlanDetailsCard } from "@/components/reading-commitments/CommitmentDetails";
import { GoalDialog } from "@/components/reading-commitments/GoalDialog";
import { PlanDialog } from "@/components/reading-commitments/PlanDialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context";
import { useBooksContext } from "@/context/BooksContext";
import { useLocalToday } from "@/hooks/useLocalToday";
import { useReadingCommitments } from "@/hooks/useReadingCommitments";
import { getPlanCards } from "@/lib/readingCommitmentCards";
import { getGoalProgress, type ReadingGoal, type ReadingPlan } from "@/lib/readingCommitments";
import type { Book, Series } from "@/types";

const commitmentGrid = "grid gap-4 @min-[36rem]:grid-cols-2";

function PastCommitments({ label, children, initiallyOpen = false }: { label: string; children: ReactNode; initiallyOpen?: boolean }) {
  return (
    <details open={initiallyOpen}>
      <summary className="cursor-pointer rounded font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{label}</summary>
      <ul className={`mt-4 ${commitmentGrid}`}>{children}</ul>
    </details>
  );
}

function GoalsSection({ goals, books, today }: { goals: ReadingGoal[]; books: Book[]; today: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const ordered = [...goals].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const items = ordered.map(goal => ({ goal, progress: getGoalProgress(goal, books, today) }));
  const current = items.filter(item => item.progress.phase !== "past");
  const past = items.filter(item => item.progress.phase === "past").reverse();

  function renderItem({ goal, progress }: typeof items[number]) {
    return <li key={goal.id} className="min-w-0">
      <GoalDetailsCard goal={goal} progress={progress} books={books} today={today}
        focusAfterRemove={() => heading.current?.focus()} />
    </li>;
  }

  return (
    <section aria-labelledby="reading-goals-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="reading-goals-heading" ref={heading} tabIndex={-1} className="font-heading text-2xl">Goals</h2>
        <GoalDialog trigger={<Button className="min-h-11 rounded-full px-4">Add goal</Button>} />
      </div>
      {current.length ? <ul className={commitmentGrid}>{current.map(renderItem)}</ul>
        : <p className="text-muted-foreground">{goals.length ? "No active or upcoming goals." : "Set a target for how many books you want to finish in a period."}</p>}
      {past.length > 0 && <PastCommitments label={`Past goals (${past.length})`}>{past.map(renderItem)}</PastCommitments>}
    </section>
  );
}

function PlansSection({ plans, books, series, today }: { plans: ReadingPlan[]; books: Book[]; series: Series[]; today: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const items = getPlanCards(plans, books, series, today);
  const current = items.filter(item => !item.completed && !item.overdue).concat(items.filter(item => item.overdue));
  const past = items.filter(item => item.completed).reverse();

  function renderItem(item: typeof items[number]) {
    return <li key={item.plan.id} className="min-w-0">
      <PlanDetailsCard item={item} focusAfterRemove={() => heading.current?.focus()} />
    </li>;
  }

  return (
    <section aria-labelledby="reading-plans-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="reading-plans-heading" ref={heading} tabIndex={-1} className="font-heading text-2xl">Plans</h2>
        <PlanDialog books={books} series={series} trigger={<Button className="min-h-11 rounded-full px-4">Add plan</Button>} />
      </div>
      {current.length ? <ul className={commitmentGrid}>{current.map(renderItem)}</ul>
        : <p className="text-muted-foreground">{plans.length ? "No open plans." : "Set a date to start or finish a book or series, or to reach a point in a book."}</p>}
      {past.length > 0 && <PastCommitments label={`${past.some(item => item.start || item.point) ? "Completed" : "Finished"} plans (${past.length})`} initiallyOpen>{past.map(renderItem)}</PastCommitments>}
    </section>
  );
}

function GoalsPlansContent({ userId, embedded }: { userId: string; embedded: boolean }) {
  const { data, error, reload } = useReadingCommitments(userId);
  const { books, loading: booksLoading, error: booksError, reload: reloadBooks } = useBooksContext();
  const library = useMemo(() => books.filter(book => book.user_id === userId), [books, userId]);
  const today = useLocalToday();
  const failed = error || Boolean(booksError);

  function retry() {
    if (error) reload();
    if (booksError) void reloadBooks();
  }

  return (
    <div className="@container mx-auto w-full max-w-4xl space-y-8">
      {!embedded && <PageHeader title="Goals &amp; Plans" />}
      {failed ? <div role="alert" className="space-y-3">
        <p>{error ? "Could not load your goals and plans." : "Could not load your library."}</p>
        <Button onClick={retry}>Try again</Button>
      </div> : !data || booksLoading ? <LoadingIndicator variant="section" label="Loading your goals and plans…" />
        : <>
          <GoalsSection goals={data.goals} books={library} today={today} />
          <PlansSection plans={data.plans} books={library} series={data.series} today={today} />
        </>}
    </div>
  );
}

export default function GoalsPlans({ embedded = false }: { embedded?: boolean } = {}) {
  const { user } = useAuth();
  return user ? <GoalsPlansContent key={user.id} userId={user.id} embedded={embedded} /> : null;
}
