import readingJournalLogo from "@/assets/rj-logo-transparent.png";
import { PageHeader } from "@/components/design/PageHeader";
import { useRef, useState, type ReactNode, type Ref } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen, RefreshCw } from "lucide-react";
import LoadingIndicator from "@/components/LoadingIndicator";
import ReadingProgressDialog, { type ReadingProgressMode } from "@/components/ReadingProgressDialog";
import { GoalDetailsCard, PlanDetailsCard } from "@/components/reading-commitments/CommitmentDetails";
import { BookShelf, ReadingBookCard, type HomeBook } from "@/components/redesign/HomeCards";
import { QuickProgress } from "@/components/redesign/RedesignHome";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/reading-journal";
import { useAuth } from "@/context";
import { useBooksContext } from "@/context/BooksContext";
import { useRecommendations } from "@/context/RecommendationsContext";
import { useDetailSectionAnchor } from "@/hooks/useDetailSectionAnchor";
import { useLocalToday } from "@/hooks/useLocalToday";
import { useReadingCommitments } from "@/hooks/useReadingCommitments";
import { useShelfDrag } from "@/hooks/useShelfDrag";
import { getHomeCommitments } from "@/lib/readingCommitmentCards";
import { recommendationCandidateKey, recommendationDetailPath } from "@/lib/recommendationIdentity";
import type { Book } from "@/types";

const RECENTLY_FINISHED_DAYS = 28;

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseLocalDateOnly(value?: string): Date | null {
  if (!value) return null;

  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, monthIndex, day);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== monthIndex ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

function isRecentlyFinished(book: Book, today = new Date()): boolean {
  const finishedDate = parseLocalDateOnly(book.date_finished);
  if (!finishedDate) return false;

  const end = startOfLocalDay(today);
  const start = new Date(end);
  start.setDate(start.getDate() - RECENTLY_FINISHED_DAYS);

  return finishedDate >= start && finishedDate <= end;
}

function toHomeBook(book: Book): HomeBook {
  return {
    id: book.id,
    title: book.title,
    author: book.authors.join(", "),
    cover: book.cover_url,
    currentPage: Math.max(0, book.current_page ?? 0),
    totalPages: book.total_pages,
    status: book.status,
  };
}

function HomeSection({ id, title, children, sectionRef, headingRef }: {
  id: string; title: string; children: ReactNode; sectionRef?: Ref<HTMLElement>; headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <section ref={sectionRef} className="rj-home-section" aria-labelledby={id}>
      <h2 id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h2>
      {children}
    </section>
  );
}

function HomeCommitment({ userId, books }: { userId: string; books: Book[] }) {
  const { data, error, reload } = useReadingCommitments(userId, false);
  const today = useLocalToday();
  const heading = useRef<HTMLHeadingElement>(null);
  const library = books.filter(book => book.user_id === userId);
  const cards = data ? getHomeCommitments(data.goals, data.plans, library, data.series, today) : [];
  const showCards = !error && cards.length > 0;
  const drag = useShelfDrag<HTMLDivElement>(showCards);
  const focusAfterRemove = () => heading.current?.focus();

  return (
    <HomeSection id="home-goals-plans" title="Goals & Plans" headingRef={heading}>
      {error ? <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
        <p>Couldn’t load your goals and plans.</p>
        <Button size="sm" variant="outline" onClick={reload}>Try again</Button>
      </div> : !data ? <LoadingIndicator label="Loading your goals and plans…" />
        : showCards ? (
          <div {...drag} className="rj-shelf-scroll rj-home-commitments" tabIndex={cards.length > 1 ? 0 : undefined}
            role="group" aria-labelledby="home-goals-plans">
            {cards.map(item => item.kind === "goal"
              ? <GoalDetailsCard key={`goal-${item.goal.id}`} goal={item.goal} progress={item.progress}
                books={library} today={today} focusAfterRemove={focusAfterRemove} />
              : <PlanDetailsCard key={`plan-${item.plan.plan.id}`} item={item.plan} focusAfterRemove={focusAfterRemove} />)}
          </div>
        ) : <EmptyState compact message="No active or recently completed goals or plans." />}
    </HomeSection>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { books, loading, error, reload } = useBooksContext();
  const recommendations = useRecommendations();
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState("");
  const [progress, setProgress] = useState<{ book: Book; open: boolean; mode: ReadingProgressMode } | null>(null);
  const progressTrigger = useRef<HTMLButtonElement | null>(null);
  const homeRef = useRef<HTMLDivElement>(null);
  const recommendationsRef = useDetailSectionAnchor("recommendations", !loading && !recommendations.loading);

  const currentlyReading = books.filter(book => book.status === "Reading").map(toHomeBook);
  const paused = books.filter(book => book.status === "Paused").map(toHomeBook);
  const upNext = books.filter(book => book.status === "Up Next").map(toHomeBook);
  const today = new Date();
  const recentlyFinished = books
    .filter(book => isRecentlyFinished(book, today))
    .sort((a, b) => (b.date_finished ?? "").localeCompare(a.date_finished ?? ""))
    .map(toHomeBook);

  function openBook(book: HomeBook) {
    navigate(`/books/${book.id}`);
  }

  function openProgress(book: HomeBook, trigger: HTMLButtonElement, mode: ReadingProgressMode = "progress_update") {
    const record = books.find(item => item.id === book.id);
    if (!record) return;
    progressTrigger.current = trigger;
    setProgress({ book: record, open: true, mode });
  }

  if (loading) {
    return <LoadingIndicator variant="page" label="Loading your library…" />;
  }

  if (error) {
    return (
      <EmptyState
        icon={RefreshCw}
        title="Your reading space couldn’t load"
        message={error}
        action={<Button variant="outline" onClick={() => void reload()}>Try again</Button>}
      />
    );
  }

  return (
    <div ref={homeRef} tabIndex={-1} className="rj-app-home">
      <PageHeader headingClassName="text-lg" title={<span className="inline-flex items-center gap-2">
        <img src={readingJournalLogo} alt="" className="size-8 shrink-0 object-contain" />
        <span>Reading Journal</span>
      </span>} />
      {currentlyReading.length > 0 ? (
        <QuickProgress
          books={currentlyReading}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onRead={openProgress}
          onChangeDate={(book, trigger) => openProgress(book, trigger, "change_date")}
          onSession={(book, trigger) => openProgress(book, trigger, "session")}
        />
      ) : null}

      <div className="rj-app-home-shelves">
        <HomeSection id="currently-reading" title="Currently Reading">
          {currentlyReading.length === 0 ? (
            <EmptyState
              compact
              icon={BookOpen}
              title="Nothing currently reading"
              message="Choose a book from your library to start reading."
              action={<Button asChild variant="outline"><Link to="/library">Browse library</Link></Button>}
            />
          ) : currentlyReading.length === 1 ? (
            <ReadingBookCard book={currentlyReading[0]} onOpen={openBook} />
          ) : (
            <BookShelf books={currentlyReading} onOpen={openBook} showStatus={false} />
          )}
        </HomeSection>

        {user && <HomeCommitment key={user.id} userId={user.id} books={books} />}

        {upNext.length > 0 && (
          <HomeSection id="up-next" title="Up Next">
            <BookShelf books={upNext} onOpen={openBook} showStatus={false} />
          </HomeSection>
        )}

        {paused.length > 0 && (
          <HomeSection id="paused" title="Paused">
            <BookShelf books={paused} onOpen={openBook} showStatus={false} />
          </HomeSection>
        )}

        <HomeSection id="recently-finished" title="Recently Finished">
          {recentlyFinished.length > 0
            ? <BookShelf books={recentlyFinished} onOpen={openBook} showStatus={false} />
            : <EmptyState compact message="No books finished in the last 4 weeks." />}
        </HomeSection>

        <HomeSection id="recommendations" title="Recommended for you" sectionRef={recommendationsRef}>
          {recommendations.items.length > 0 && <BookShelf
            label="Recommendations"
            books={recommendations.items.map(item => {
              const id = recommendationCandidateKey(item);
              return {
                id,
                title: item.title,
                author: item.authors.join(", "),
                cover: item.coverUrl,
                disliked: recommendations.disliked.has(id),
              };
            })}
            showStatus={false}
            onOpen={book => navigate(recommendationDetailPath(book.id))}
          />}
          {recommendations.error ? <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
            <p>{recommendations.error}</p>
            <Button variant="outline" size="sm" onClick={recommendations.retry}>Try again</Button>
          </div> : recommendations.items.length === 0 && (recommendations.loading
            ? <LoadingIndicator label="Loading recommendations…" />
            : <EmptyState compact message="No recommendations right now." />)}
        </HomeSection>
      </div>

      {progress && (
        <ReadingProgressDialog
          book={books.find(book => book.id === progress.book.id) ?? progress.book}
          mode={progress.mode}
          open={progress.open}
          onOpenChange={(open) => setProgress(current => current && { ...current, open })}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const trigger = progressTrigger.current;
            if (trigger?.isConnected && !trigger.disabled) trigger.focus({ preventScroll: true });
            else homeRef.current?.focus({ preventScroll: true });
            setProgress(current => current?.open ? current : null);
          }}
        />
      )}
    </div>
  );
}
