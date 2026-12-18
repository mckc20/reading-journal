import { ChevronRight } from "lucide-react";
import { BookStatus, type BookStatusProps } from "@/components/reading-journal/BookStatus";
import { SeriesCoverStack, type SeriesCoverBook } from "./SeriesCoverStack";
import "./library-preview.css";

interface LibrarySeriesEntry {
  id: string;
  title: string;
  author: string;
  status: BookStatusProps["status"];
  books: SeriesCoverBook[];
  favorite?: boolean;
}

export function LibrarySeriesRow({ entry, onOpen }: {
  entry: LibrarySeriesEntry;
  onOpen: (id: string) => void;
}) {
  return (
    <article className="rj-library-list-row rj-series-card" data-muted={entry.books.some(book => book.status === "Wishlist") || undefined}>
      <div className="rj-library-list-media">
        <SeriesCoverStack books={entry.books} favorite={entry.favorite} />
      </div>
      <div className="rj-library-list-copy">
        <div className="rj-library-list-heading">
          <button type="button" className="rj-book-title rj-library-title rj-library-list-title"
            onClick={() => onOpen(entry.id)}>{entry.title}</button>
          <span className="rj-muted rj-library-list-description">{entry.author}</span>
        </div>
        <div className="rj-library-list-status">
          <BookStatus status={entry.status} />
        </div>
      </div>
      <ChevronRight className="rj-library-list-arrow" aria-hidden="true" />
    </article>
  );
}

export function LibrarySeriesEntries({ entries, onOpen }: {
  entries: LibrarySeriesEntry[];
  onOpen: (id: string) => void;
}) {
  return (
    <div className="rj-library-books-panel">
      <ul aria-label="Series collection" data-view="list" className="rj-library-list">
        {entries.map(entry => <li key={entry.id}><LibrarySeriesRow entry={entry} onOpen={onOpen} /></li>)}
      </ul>
    </div>
  );
}
