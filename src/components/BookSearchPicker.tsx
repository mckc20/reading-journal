import { useId, useMemo, type ReactNode, type Ref } from "react";
import { BookCover } from "@/components/reading-journal/BookCover";
import { BookStatus, type BookStatusProps } from "@/components/reading-journal/BookStatus";
import { SearchPickerInput, searchPickerResultsClassName, searchPickerRowClassName } from "@/components/ui/search-picker";

export interface BookSearchEntry {
  id: string;
  title: string;
  author: string;
  cover?: string | null;
  status?: BookStatusProps["status"];
  thumbnail?: ReactNode;
  kindLabel?: string;
}

export function BookSearchPicker({ books, selected, query, onQueryChange, onToggle, disabled, searchRef, single = false, preserveOrder = false, itemLabel = "books" }: {
  books: readonly BookSearchEntry[];
  selected: ReadonlySet<string>;
  query: string;
  onQueryChange: (query: string) => void;
  onToggle: (id: string, checked: boolean) => void;
  disabled?: boolean;
  searchRef?: Ref<HTMLInputElement>;
  single?: boolean;
  preserveOrder?: boolean;
  itemLabel?: string;
}) {
  const groupName = useId();
  const needle = query.trim().toLocaleLowerCase();
  const sortedBooks = useMemo(() => preserveOrder ? books : [...books].sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }),
  ), [books, preserveOrder]);
  const results = needle
    ? sortedBooks.filter(book => `${book.title} ${book.author}`.toLocaleLowerCase().includes(needle))
    : sortedBooks;

  return <div className="min-w-0 space-y-2">
    <SearchPickerInput inputRef={searchRef} aria-label={`Search ${itemLabel}`} placeholder="Search by title or author" value={query}
      disabled={disabled} onChange={event => onQueryChange(event.target.value)} />
    {results.length > 0 ? <ul aria-label={needle ? (itemLabel === "books" ? "Book search results" : "Search results") : `Available ${itemLabel}`}
      className={searchPickerResultsClassName}>
      {results.map(book => <li key={book.id}>
        <label className={searchPickerRowClassName}>
          <input type={single ? "radio" : "checkbox"} name={single ? groupName : undefined}
            className="size-[18px] shrink-0 accent-primary" disabled={disabled}
            checked={selected.has(book.id)} onChange={event => onToggle(book.id, event.target.checked)} />
          {book.thumbnail ?? <BookCover src={book.cover} title={book.title} className="w-8 shrink-0" decorative />}
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <span className="block text-sm font-medium">{book.title}</span>
            <span className="block text-xs text-muted-foreground">{book.kindLabel && `${book.kindLabel} · `}{book.author || "Unknown author"}</span>
            {book.status && <BookStatus status={book.status} />}
          </span>
        </label>
      </li>)}
    </ul> : <p className="text-sm text-muted-foreground">
      {books.length ? `No matching ${itemLabel}.` : `There are no eligible ${itemLabel} to add.`}
    </p>}
  </div>;
}
