import { useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { Plus } from "lucide-react";
import type { AddBookDialogLaunchOptions } from "@/components/AppLayout";
import { BookSearchPicker } from "@/components/BookSearchPicker";
import { ReorderableBookList } from "@/components/ReorderableBookList";
import { Button } from "@/components/ui/button";
import { collectionItemKey } from "@/lib/customCollections";
import { getSeriesCardStatus, getSeriesAuthors } from "@/lib/seriesDetails";
import type { LibrarySeriesSource } from "@/pages/library/useLibrarySeries";
import { SeriesCoverStack } from "./SeriesCoverStack";
import type { Book } from "@/types";
import type { LibraryPreviewBook } from "./LibraryPreview";

export type OpenCollectionBookForm = (
  options: Pick<AddBookDialogLaunchOptions, "onCreated" | "onCancel">,
  trigger: HTMLElement,
) => void;

export function useCollectionBookCreation({
  openBook, onCreated, onCloseAutoFocus, disabled,
}: {
  openBook?: OpenCollectionBookForm;
  onCreated: (book: Book, warning?: string) => void;
  onCloseAutoFocus: (event: Event) => void;
  disabled: boolean;
}) {
  const [creating, setCreating] = useState(false);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const returningFromCreate = useRef(false);

  return {
    creating,
    createTrigger,
    createBook: openBook && ((trigger: HTMLButtonElement) => {
      if (disabled) return;
      returningFromCreate.current = true;
      setCreating(true);
      openBook({
        onCreated: (book, warning) => {
          setCreating(false);
          onCreated(book, warning);
        },
        onCancel: () => setCreating(false),
      }, trigger);
    }),
    onOpenAutoFocus(event: Event) {
      if (!returningFromCreate.current) return;
      returningFromCreate.current = false;
      if (createTrigger.current) {
        event.preventDefault();
        createTrigger.current.focus();
      }
    },
    onCloseAutoFocus(event: Event) {
      if (creating) event.preventDefault();
      else onCloseAutoFocus(event);
    },
  };
}

export function CollectionItemsField({
  books, seriesSource, orderedIds, query, onQueryChange, onToggle, onReorder, onCreateBook, createTrigger,
  loading, error, onRetry, disabled, children,
}: {
  books: LibraryPreviewBook[];
  seriesSource: LibrarySeriesSource;
  orderedIds: string[];
  query: string;
  onQueryChange: (query: string) => void;
  onToggle: (id: string, included: boolean) => void;
  onReorder: (ids: string[]) => void;
  onCreateBook?: (trigger: HTMLButtonElement) => void;
  createTrigger: Ref<HTMLButtonElement>;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  disabled: boolean;
  children?: ReactNode;
}) {
  const searchInput = useRef<HTMLInputElement>(null);
  const entries = useMemo(() => [
    ...books.map(book => ({ ...book, id: collectionItemKey({ kind: "book", id: book.id }) })),
    ...seriesSource.groups.map(group => ({
      id: collectionItemKey({ kind: "series", id: group.seriesId }),
      title: group.name,
      author: getSeriesAuthors(group.books).join(", "),
      status: getSeriesCardStatus(group.books),
      kindLabel: "Series",
      thumbnail: <div className="w-8 shrink-0">
        <SeriesCoverStack books={group.books} className="rj-library-series-thumbnail" />
      </div>,
    })),
  ], [books, seriesSource.groups]);
  const entriesById = new Map(entries.map(entry => [entry.id, entry]));
  const selectedItems = orderedIds.flatMap(id => entriesById.get(id) ?? []);

  return <fieldset className="rj-collection-book-field">
    <legend>Books and series</legend>
    {children}
    {loading || seriesSource.loading ? <p role="status">Loading your books and series…</p>
      : error || seriesSource.error ? <div className="grid justify-items-start gap-2">
        <p role="alert">Your books and series couldn’t load.</p>
        <Button type="button" variant="outline" disabled={disabled} onClick={error ? onRetry : seriesSource.onRetry}>Try again</Button>
      </div>
      : <BookSearchPicker books={entries} selected={new Set(orderedIds)} itemLabel="books and series" query={query} onQueryChange={onQueryChange}
        onToggle={onToggle} disabled={disabled} searchRef={searchInput} />}
    {onCreateBook && <Button ref={createTrigger} type="button" variant="outline" className="justify-self-start"
      aria-disabled={disabled} onClick={event => onCreateBook(event.currentTarget)}>
      <Plus aria-hidden="true" />Create new book
    </Button>}
    {!loading && !error && !seriesSource.loading && !seriesSource.error && (selectedItems.length > 0
      ? <ReorderableBookList books={selectedItems} label="Selected books and series" disabled={disabled} onReorder={onReorder}
        onRemove={(id, byKeyboard) => {
          onToggle(id, false);
          if (byKeyboard) searchInput.current?.focus();
        }} />
      : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No books or series selected yet.</p>)}
  </fieldset>;
}
