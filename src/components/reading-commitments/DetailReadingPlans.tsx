import { Button } from "@/components/ui/button";
import { useBooksContext } from "@/context/BooksContext";
import { useLocalToday } from "@/hooks/useLocalToday";
import { useDetailReadingPlans } from "@/hooks/useReadingCommitments";
import { getPlanCards } from "@/lib/readingCommitmentCards";
import type { Series } from "@/types";
import { PlanDetailsCard } from "./CommitmentDetails";

export function DetailReadingPlans({ userId, subject, focusAfterRemove }: {
  userId: string;
  subject: { kind: "book"; id: string } | { kind: "series"; series: Series };
  focusAfterRemove: () => void;
}) {
  const { books } = useBooksContext();
  const today = useLocalToday();
  const id = subject.kind === "book" ? subject.id : subject.series.id;
  const { plans, error, reload } = useDetailReadingPlans(userId, subject.kind, id);
  const series = subject.kind === "series" ? [subject.series] : [];
  const active = getPlanCards(plans, books.filter(book => book.user_id === userId), series, today)
    .filter(plan => !plan.completed && !plan.overdue);

  if (error) return <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
    <p>Couldn’t load reading plans.</p>
    <Button size="sm" variant="outline" onClick={reload}>Try again</Button>
  </div>;
  if (!active.length) return null;

  return (
    <ul className="grid gap-2" aria-label="Active reading plans">
      {active.map(item => <li key={item.plan.id} className="min-w-0">
        <PlanDetailsCard item={item} focusAfterRemove={focusAfterRemove} compact />
      </li>)}
    </ul>
  );
}
