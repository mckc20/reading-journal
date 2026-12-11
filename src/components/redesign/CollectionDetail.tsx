import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, Library, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { Button } from '@/components/ui/button';
import { LibraryFilterChips } from '@/components/LibraryControls';
import type { Series } from '@/types';
import { LibraryBookFilters } from './LibraryBookFilters';
import { useLibraryBookFilters } from './useLibraryBookFilters';
import { EmptyState } from '@/components/reading-journal/EmptyState';
import { collectionItemKey, type CollectionContentsChanges, type CustomCollection } from '@/lib/customCollections';
import { belongsToCollection, formatCollectionContentsCount, type CollectionId } from '@/lib/libraryCollections';
import { getSeriesCardStatus, getSeriesAuthors } from '@/lib/seriesDetails';
import { compareLibraryItems, librarySorts, type LibrarySort } from '@/lib/libraryTabs';
import type { LibrarySeriesSource } from '@/pages/library/useLibrarySeries';
import { collectionDialogFocus, ConfirmCollectionChange } from './CollectionDialogs';
import { CollectionBookPicker } from './CollectionBookPicker';
import { CollectionSearch } from './CollectionSearch';
import { LibraryBookRow } from './LibraryBookList';
import { LibrarySeriesRow } from './LibrarySeriesEntries';
import type { OpenCollectionBookForm } from './CollectionBooksField';
import { EditCollectionDialog } from './EditCollectionDialog';
import { LibrarySortControl } from './LibrarySortControl';
import type { LibraryContentProps, LibraryPreviewBook } from './LibraryPreview';

export interface CollectionActions {
  toReadPicker?: ReactNode;
  onCreateBook: (collection: CollectionId, trigger: HTMLElement) => void;
  onCreateCustomBook?: OpenCollectionBookForm;
  onAddBook: (collection: CollectionId, bookId: string) => Promise<void>;
  onOpenSeries?: (id: string) => void;
}

const noBooks: LibraryPreviewBook[] = [];
const customSorts = [{ value: 'custom', label: 'Custom order' }, ...librarySorts] as const;
type CollectionSort = (typeof customSorts)[number]['value'];

export function CollectionDetail({
  collection, customBooks = noBooks, books, loading, error, onRetry, onOpenBook, onBack,
  initialSort, actions, series, seriesSource, memberSeries, positions, onEdit, onDelete, onSetMembership, onSaveContents,
}: {
  collection: CollectionId | CustomCollection;
  customBooks?: LibraryPreviewBook[];
  seriesSource?: LibrarySeriesSource;
  memberSeries?: ReadonlyMap<string, unknown>;
  positions?: ReadonlyMap<string, number>;
  onEdit?: (name: string, description: string) => Promise<CustomCollection>;
  onDelete?: () => Promise<void>;
  onSetMembership?: (bookId: string, included: boolean) => Promise<void>;
  onSaveContents?: (changes: CollectionContentsChanges) => Promise<void>;
  onBack: () => void;
  initialSort: LibrarySort;
  actions: CollectionActions;
  series?: Series[];
} & Omit<LibraryContentProps, 'initialQuery'>) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<CollectionSort>(typeof collection === 'string' ? initialSort : 'custom');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null);
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const addTrigger = useRef<HTMLButtonElement>(null);
  const collectionActionsTrigger = useRef<HTMLButtonElement>(null);
  const menuAction = useRef<(() => void) | null>(null);
  const needle = query.trim().toLocaleLowerCase();
  const builtIn = typeof collection === 'string' ? collection : undefined;
  const isToRead = builtIn === 'To Read';
  const title = typeof collection === 'string' ? collection : collection.name;
  const members = useMemo(() => builtIn ? books.filter(book => belongsToCollection(builtIn, book)) : customBooks,
    [builtIn, books, customBooks]);
  const { filters, chips, options, filteredBooks, toggleFilter, clearFilters } = useLibraryBookFilters(members, series);
  const seriesGroups = seriesSource?.groups.filter(group => memberSeries?.has(group.seriesId)) ?? [];
  const hasSeries = Boolean(memberSeries?.size);
  const seriesLoading = hasSeries && seriesSource?.loading;
  const seriesError = hasSeries && seriesSource?.error;
  const collectionLoading = loading || seriesLoading;
  const collectionError = error || seriesError;
  const showBookFilters = Boolean(builtIn || members.length || loading || error);
  const openSeries = actions.onOpenSeries;
  const seriesDates = new Map(series?.map(item => [item.id, item.created_at]));
  const seriesEntries = seriesLoading || seriesError || !openSeries ? [] : seriesGroups.map(group => ({
    id: group.seriesId,
    title: group.name,
    author: getSeriesAuthors(group.books).join(', '),
    addedAt: seriesDates.get(group.seriesId),
    books: group.books,
    favorite: group.isFavorite,
    status: getSeriesCardStatus(group.books),
  }));
  const visible = [
    ...(loading || error ? [] : filteredBooks).map(book => ({ kind: 'book' as const, item: book })),
    ...seriesEntries.map(entry => ({ kind: 'series' as const, item: entry })),
  ].filter(({ item }) => `${item.title} ${item.author}`.toLocaleLowerCase().includes(needle));
  function position(kind: 'book' | 'series', id: string) {
    return positions?.get(collectionItemKey({ kind, id })) ?? Number.MAX_SAFE_INTEGER;
  }

  const memberKeys = [
    ...members.map(book => ({ kind: 'book' as const, id: book.id })),
    ...seriesGroups.map(group => ({ kind: 'series' as const, id: group.seriesId })),
  ].sort((a, b) => position(a.kind, a.id) - position(b.kind, b.id)).map(collectionItemKey);
  visible.sort((a, b) => sort === 'custom' ? position(a.kind, a.item.id) - position(b.kind, b.item.id)
    : compareLibraryItems(a.item, b.item, sort));
  const candidates = pickerOpen && builtIn
    ? books.filter(book => book.status !== 'Wishlist' && !belongsToCollection(builtIn, book))
      .sort((a, b) => compareLibraryItems(a, b, 'title'))
    : [];

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  function handleMenuCloseAutoFocus(event: Event) {
    const action = menuAction.current;
    if (!action) return;
    event.preventDefault();
    menuAction.current = null;
    action();
  }

  return <section className="rj-redesign rj-library-preview rj-collection-detail" aria-labelledby={headingId}>
    <header className="rj-collection-detail-header">
      <div className={builtIn ? "rj-collection-title-row" : "rj-collection-title-row rj-custom-collection-title-row"}>
        <div className="rj-collection-title-group">
          <Button type="button" variant="ghost" size="icon-lg" className="rj-collection-back" aria-label="All collections" onClick={onBack}>
            <ChevronLeft className="size-5" aria-hidden="true" />
          </Button>
          <div className="rj-collection-heading">
            <h1 id={headingId} ref={heading} tabIndex={-1}>{title}</h1>
            {!loading && !error && !seriesLoading && !seriesError &&
              <p className="rj-muted rj-collection-count">{formatCollectionContentsCount(members.length, seriesGroups.length)}</p>}
            {typeof collection !== 'string' && collection.description && <p className="rj-collection-description">{collection.description}</p>}
          </div>
        </div>
        <div className="rj-collection-title-actions">
          {isToRead && actions.toReadPicker}
          {builtIn && !isToRead && <DropdownMenu.Root modal={false} onOpenChange={open => { if (open) menuAction.current = null; }}>
            <DropdownMenu.Trigger asChild><Button ref={addTrigger}><Plus aria-hidden="true" />Add book</Button></DropdownMenu.Trigger>
            <DropdownMenu.Content className="rj-add-menu" align="end" sideOffset={6} onCloseAutoFocus={handleMenuCloseAutoFocus}>
              <DropdownMenu.Item onSelect={() => {
                menuAction.current = () => {
                  if (addTrigger.current) actions.onCreateBook(builtIn, addTrigger.current);
                };
              }}><Plus size={16} aria-hidden="true" />Create new</DropdownMenu.Item>
              <DropdownMenu.Item disabled={loading || Boolean(error)} onSelect={() => {
                menuAction.current = () => setPickerOpen(true);
              }}><Library size={16} aria-hidden="true" />Choose from library</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>}
          {((onEdit && onSaveContents) || onDelete) && <DropdownMenu.Root modal={false} onOpenChange={open => { if (open) menuAction.current = null; }}>
            <DropdownMenu.Trigger asChild>
              <Button ref={collectionActionsTrigger} type="button" variant="ghost" size="icon-lg" className="size-11"
                aria-label="More collection actions">
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="rj-add-menu" align="end" sideOffset={6} onCloseAutoFocus={handleMenuCloseAutoFocus}>
                {onEdit && onSaveContents && <DropdownMenu.Item onSelect={() => { menuAction.current = () => setDialog('edit'); }}>
                  <Pencil size={16} aria-hidden="true" />Edit collection
                </DropdownMenu.Item>}
                {onDelete && <DropdownMenu.Item className="text-destructive" onSelect={() => { menuAction.current = () => setDialog('delete'); }}>
                  <Trash2 size={16} aria-hidden="true" />Delete collection
                </DropdownMenu.Item>}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>}
        </div>
      </div>
    </header>
    <CollectionSearch collection={collection === 'Favorites' ? 'Favorite books' : builtIn ? `${title} books` : title}
      query={query} onQueryChange={setQuery}>
      {({ desktopSearch }) => <>
        <div className="rj-library-books-toolbar rj-collection-book-tools">
          <div className="rj-library-search-toolbar">{desktopSearch}</div>
          {(showBookFilters || seriesGroups.length > 0) &&
            <LibrarySortControl value={sort} onChange={setSort} options={builtIn ? librarySorts : customSorts} />}
          {showBookFilters && <LibraryBookFilters filters={filters} options={options} count={chips.length} onToggle={toggleFilter}
            onClear={() => clearFilters()} />}
        </div>
        {showBookFilters && chips.length > 0 && <div className="mb-4">
          <LibraryFilterChips chips={chips.map(chip => ({ label: chip.label, onRemove: () => clearFilters(chip.keys) }))}
            onClear={() => clearFilters()} />
        </div>}
        {collectionLoading && <p role="status">{builtIn ? 'Loading books…' : 'Loading collection…'}</p>}
        {!collectionLoading && collectionError && <EmptyState title={error ? 'Your collection couldn’t load' : 'Your series couldn’t load'}
          message={<span role="alert">{collectionError}</span>}
          action={<Button onClick={error ? onRetry : seriesSource?.onRetry}>Try again</Button>} />}
        {visible.length > 0 && <div className="rj-library-books-panel">
          <ul className="rj-library-list" data-view="list" aria-label={builtIn ? 'Library books' : 'Collection items'}>
            {visible.map(({ kind, item }) => <li key={`${kind}/${item.id}`}>
              {kind === 'book' ? <LibraryBookRow book={item} onOpenBook={onOpenBook} />
                : openSeries && <LibrarySeriesRow entry={item} onOpen={openSeries} />}
            </li>)}
          </ul>
        </div>}
        {!visible.length && !collectionLoading && !collectionError && (needle || chips.length > 0
          ? <EmptyState title={builtIn ? 'No books found' : 'No items found'} message="Try another search or clear the filters."
            action={<Button variant="outline" onClick={() => { setQuery(''); clearFilters(); }}>Clear search and filters</Button>} />
          : <EmptyState title={builtIn ? 'No books here yet' : 'This collection is empty'} message={isToRead
            ? 'Mark a book as To Read to add it to this collection.'
            : builtIn ? 'Use Add book to add to this collection.'
            : 'Use Edit collection in the collection actions menu to add books or series.'} />)}
      </>}
    </CollectionSearch>
    {pickerOpen && builtIn && <CollectionBookPicker collection={builtIn}
      books={candidates} onAdd={id => actions.onAddBook(builtIn, id)}
      onClose={() => setPickerOpen(false)}
      onCloseAutoFocus={collectionDialogFocus(addTrigger.current, heading.current)} />}
    {typeof collection !== 'string' && seriesSource && onEdit && onSetMembership && onSaveContents &&
      <EditCollectionDialog open={dialog === 'edit'} collection={collection} books={books}
        memberKeys={memberKeys} loading={loading} error={error} onRetry={onRetry}
        seriesSource={seriesSource}
        onSaveDetails={onEdit} onSetMembership={onSetMembership} onSaveContents={onSaveContents} onCreateBook={actions.onCreateCustomBook}
        onClose={() => setDialog(null)} onCloseAutoFocus={collectionDialogFocus(collectionActionsTrigger.current, heading.current)} />}
    {dialog === 'delete' && onDelete && <ConfirmCollectionChange title="Delete collection?"
      description={`“${title}” will be deleted. Its books and series will stay in your library or wishlist.`}
      action="Delete collection" failure="Couldn’t delete this collection. Try again." onConfirm={onDelete}
      onClose={() => setDialog(null)} onCloseAutoFocus={collectionDialogFocus(collectionActionsTrigger.current, heading.current)} />}
  </section>;
}
