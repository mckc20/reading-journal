import { bookJournalHref } from "@/lib/journalLinks";
import { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useBooksContext } from "@/context/BooksContext";
import { useLocalToday } from "@/hooks/useLocalToday";
import { useReadingCommitments } from "@/hooks/useReadingCommitments";
import { BOOK_FINISHED_EVENT, launchReadingConfetti } from "@/lib/confetti";
import { getNewReadingMilestones, type ReadingMilestone } from "@/lib/readingCommitmentCards";
import type { Book } from "@/types";

type Celebration = { kind: "book"; bookId: string } | { kind: "milestones"; milestones: ReadingMilestone[] };

function milestoneTitle(milestones: ReadingMilestone[]) {
  if (milestones.length > 1) return "You reached your reading milestones!";
  return milestones[0]?.kind === "goal" ? "You reached your reading goal!" : "You completed your reading plan!";
}

export default function ReadingCelebration() {
  const { user } = useAuth();
  return user ? <ReadingCelebrationDialog key={user.id} userId={user.id} /> : null;
}

function ReadingCelebrationDialog({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const previousBooks = useRef<readonly Book[] | null>(null);
  const [pending, setPending] = useState<Celebration[]>([]);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [savingRating, setSavingRating] = useState(false);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const { books, loading, error: booksError, updateBook } = useBooksContext();
  const { data, error: commitmentsError } = useReadingCommitments(userId, false);
  const today = useLocalToday();
  const navigate = useNavigate();
  const bookId = celebration?.kind === "book" ? celebration.bookId : null;
  const book = bookId ? books.find((item) => item.id === bookId) ?? null : null;

  useEffect(() => {
    function handleBookFinished(event: Event) {
      const { bookId } = (event as CustomEvent<{ bookId: string }>).detail;
      setPending(current => [{ kind: "book", bookId }, ...current]);
    }

    window.addEventListener(BOOK_FINISHED_EVENT, handleBookFinished);
    return () => {
      window.removeEventListener(BOOK_FINISHED_EVENT, handleBookFinished);
    };
  }, []);

  useEffect(() => {
    if (loading || booksError) {
      previousBooks.current = null;
      return;
    }

    const previous = previousBooks.current;
    if (!previous) {
      previousBooks.current = books;
      return;
    }
    if (!data || commitmentsError || previous === books) return;
    previousBooks.current = books;
    // Both snapshots use the same commitments and date so loading, editing a
    // goal, or passing midnight can't replay an already-completed milestone.
    const ownedBooks = (items: readonly Book[]) => items.filter(item => item.user_id === userId);
    const milestones = getNewReadingMilestones(data.goals, data.plans, data.series, ownedBooks(previous), ownedBooks(books), today);
    if (milestones.length) setPending(current => [...current, { kind: "milestones", milestones }]);
  }, [books, loading, booksError, data, commitmentsError, today, userId]);

  useEffect(() => {
    const [next] = pending;
    if (!next || celebration) return;
    let frame = 0;
    function checkForOpenDialog() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        // Wait for the saving panel or book celebration to finish closing.
        if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
        returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setPending(current => current.filter(item => item !== next));
        setRatingError(null);
        setCelebration(next);
        setOpen(true);
      });
    }
    const observer = new MutationObserver(checkForOpenDialog);
    observer.observe(document.body, { childList: true, subtree: true });
    checkForOpenDialog();
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [pending, celebration]);

  async function setRating(rating: number) {
    if (!bookId) return;

    try {
      setSavingRating(true);
      setRatingError(null);
      await updateBook(bookId, { rating });
    } catch (error) {
      setRatingError(error instanceof Error ? error.message : "Could not save your rating.");
    } finally {
      setSavingRating(false);
    }
  }

  function addReview() {
    if (!bookId) return;
    returnFocusRef.current = null;
    setOpen(false);
    navigate(bookJournalHref(bookId, new URLSearchParams({ new: "1", tag: "review" })));
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-sm" onOpenAutoFocus={launchReadingConfetti} onCloseAutoFocus={event => {
        const target = returnFocusRef.current;
        returnFocusRef.current = null;
        setCelebration(null);
        if (target?.isConnected) {
          event.preventDefault();
          target.focus({ preventScroll: true });
        }
      }}>
        {celebration?.kind === "milestones" ? <DialogHeader>
          <DialogTitle>{milestoneTitle(celebration.milestones)}</DialogTitle>
          {celebration.milestones.length === 1
            ? <DialogDescription className="break-words">{celebration.milestones[0].message}</DialogDescription>
            : <DialogDescription asChild>
              <ul className="space-y-2">
                {celebration.milestones.map(({ kind, message }, index) => <li key={index}>
                  <span>{kind === "goal" ? "Reading goal" : "Reading plan"}</span>
                  <p className="break-words font-medium text-foreground">{message}</p>
                </li>)}
              </ul>
            </DialogDescription>}
        </DialogHeader> : <DialogHeader>
          <DialogTitle>Yeah! You've finished the book!</DialogTitle>
          <DialogDescription>
            Nice work{book ? ` — ${book.title} is now marked as finished.` : ". This book is now marked as finished."}
          </DialogDescription>
        </DialogHeader>}
        {bookId && (
          <div className="space-y-2">
            <p className="text-sm font-medium">How would you rate it?</p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1" role="group" aria-label="Book rating">
                {[1, 2, 3, 4, 5].map((rating) => {
                  const selected = (book?.rating ?? 0) >= rating;
                  return (
                    <Button
                      key={rating}
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className={selected ? "text-rating hover:text-rating" : "text-muted-foreground hover:text-rating"}
                      aria-label={`Rate ${rating} out of 5`}
                      aria-pressed={book?.rating === rating}
                      disabled={savingRating}
                      onClick={() => void setRating(rating)}
                    >
                      <Star className={selected ? "fill-current" : undefined} />
                    </Button>
                  );
                })}
                <span className="ml-1 text-xs text-muted-foreground" aria-live="polite">
                  {book?.rating ? `${book.rating} out of 5` : "Not rated"}
                </span>
              </div>
              <Button type="button" size="sm" onClick={addReview} disabled={!bookId}>Add a review</Button>
            </div>
            {ratingError && <p className="text-sm text-destructive" role="alert">{ratingError}</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
