import BookRating from "@/components/reading-journal/BookRating";
import { Badge } from "@/components/ui/badge";
import { useBooksContext } from "@/context/BooksContext";
import type { JournalTimelineEntry } from "@/lib/journal";
import { cn } from "@/lib/utils";

function CurrentBookRating({ bookId }: { bookId: string }) {
  const { books, wishlistBooks } = useBooksContext();
  const book = books.find(({ id }) => id === bookId) ?? wishlistBooks.find(({ id }) => id === bookId);
  const rating = book?.rating;
  if (rating == null) return null;

  return (
    <div className="flex shrink-0 items-center gap-2">
      <BookRating rating={rating} className="mt-0 [&>svg]:size-5" />
      <span className="text-[11px] leading-4 text-muted-foreground" aria-hidden="true">
        {rating}/5 stars
      </span>
    </div>
  );
}

export default function JournalReviewHeading({ entry, as: Heading = "p", className }: {
  entry: JournalTimelineEntry;
  as?: "p" | "h3";
  className?: string;
}) {
  if (entry.type !== "review") return null;

  const bookEntry = entry.source === "book_note" ? entry : null;
  const bookTitle = bookEntry?.relatedBookTitle;
  return (
    <div className={cn("flex items-center gap-2 pb-1", className)}>
      <Heading className="order-last ms-auto min-w-0 break-words text-right text-xs font-medium">
        <Badge variant="secondary" className="h-4 px-1.5 text-[10px] tracking-normal normal-case">Review</Badge>
        {bookTitle && <> of <span className="font-serif italic">{bookTitle}</span></>}
      </Heading>
      {bookEntry && <CurrentBookRating bookId={bookEntry.bookJournalEntry.book_id} />}
    </div>
  );
}
