import LoadingIndicator from "@/components/LoadingIndicator";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Check, Tags, X } from "lucide-react";
import { Tabs } from "radix-ui";
import { useSearchParams } from "react-router-dom";
import { AuthorPhoto } from "@/components/AuthorPhoto";
import { AppHeading } from "@/components/design";
import { DeleteJournalTagDialog, EditJournalTagDialog, type JournalTagAction } from "@/components/JournalTagDialogs";
import { JournalTagMenu } from "@/components/JournalTagMenu";
import JournalTimeline from "@/components/JournalTimeline";
import { buildAuthorDetailPath, buildSeriesDetailPath } from "@/components/LinkedMetadata";
import { BookCover } from "@/components/reading-journal/BookCover";
import { CollectionSearch } from "@/components/redesign/CollectionSearch";
import { CollectionTabList } from "@/components/redesign/CollectionTabList";
import { LibrarySortControl } from "@/components/redesign/LibrarySortControl";
import { SeriesCoverStack } from "@/components/redesign/SeriesCoverStack";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { useAuthorsContext } from "@/context/AuthorsContext";
import { useBooksContext } from "@/context/BooksContext";
import { useSeries } from "@/hooks/useSeries";
import { fetchAllAuthorJournalEntryRecords } from "@/lib/authorJournal";
import { fetchAllBookJournalEntryRecords } from "@/lib/bookJournal";
import {
  authorJournalToJournalEntries,
  bookJournalToJournalEntries,
  getJournalEntryTypeLabel,
  getManualJournalEntryRecord,
  seriesJournalToJournalEntries,
  sortJournalEntries,
  standaloneJournalEntryToJournalEntry,
} from "@/lib/journal";
import { fetchAllJournalEntriesForLinking } from "@/lib/journalEntryLookup";
import { fetchAllSeriesJournalEntryRecords } from "@/lib/seriesJournal";
import { formatJournalTag, journalTagKey, visibleJournalTags } from "@/lib/journalTags";
import { buildSeriesGroups } from "@/lib/libraryShelves";
import { fetchStandaloneJournalEntries } from "@/lib/standaloneJournal";
import { noteMarkdownToText } from "@/lib/noteFormatting";
import type { JournalTimelineEntry, ManualJournalTimelineEntry } from "@/lib/journal";
import "@/components/redesign/library-preview.css";

const sortOptions = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "recently-added", label: "Recently added" },
] as const;
type JournalSort = typeof sortOptions[number]["value"];

const entryTypeOptions = ["Quote", "Thought", "Review"] as const;
const emptyFilters = { type: [] as string[], savedOnly: false };

const journalTabs = [
  { value: "books", label: "Books", entityType: "Book" },
  { value: "authors", label: "Authors", entityType: "Author" },
  { value: "series", label: "Series", entityType: "Series" },
  { value: "standalone", label: "Standalone", entityType: "Standalone" },
] as const;

async function loadJournalEntries() {
  const [bookEntries, seriesEntries, authorEntries, standaloneEntries] = await Promise.all([
    fetchAllBookJournalEntryRecords(),
    fetchAllSeriesJournalEntryRecords(),
    fetchAllAuthorJournalEntryRecords(),
    fetchStandaloneJournalEntries(),
  ]);
  return sortJournalEntries([
    ...bookJournalToJournalEntries(bookEntries),
    ...seriesJournalToJournalEntries(seriesEntries),
    ...authorJournalToJournalEntries(authorEntries),
    ...standaloneEntries.map(standaloneJournalEntryToJournalEntry),
  ]);
}

function JournalFilterPill({ label, selected, compact = false, onClick, onKeyDown, description }: {
  label: string;
  selected: boolean;
  compact?: boolean;
  onClick: React.MouseEventHandler<HTMLButtonElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLButtonElement>;
  description?: string;
}) {
  return (
    <Button type="button" variant={selected ? "secondary" : "outline"} size="xs" aria-pressed={selected} aria-description={description}
      className={`group/journal-filter h-auto max-w-full gap-0 whitespace-normal py-0.5 text-left motion-reduce:transition-none ${compact ? "min-h-[26px]!" : "min-h-9!"}`}
      onClick={onClick} onKeyDown={onKeyDown}>
      <span aria-hidden="true"
        className="grid shrink-0 grid-cols-[0fr] opacity-0 group-aria-pressed/journal-filter:grid-cols-[1fr] group-aria-pressed/journal-filter:opacity-100 motion-safe:transition-[grid-template-columns,opacity] motion-safe:duration-200">
        <span className="min-w-0 overflow-hidden">
          <Check className="mr-1" />
        </span>
      </span>
      <span className="min-w-0 break-words">{label}</span>
    </Button>
  );
}

function JournalTagPill({ tag, selected, applied = false, onToggle, onAction }: {
  tag: string;
  selected: boolean;
  applied?: boolean;
  onToggle: () => void;
  onAction: (action: JournalTagAction, trigger: HTMLElement | null) => void;
}) {
  const label = formatJournalTag(tag);
  return (
    <JournalTagMenu tag={tag} onActivate={onToggle} onAction={onAction}>
      {({ "aria-description": description, onClick, onKeyDown }) => applied ? (
        <Button type="button" variant="secondary" size="xs" aria-label={`Remove ${label}`}
          aria-description={description} className="min-h-0! max-w-full rounded-full pr-1.5"
          onClick={onClick} onKeyDown={onKeyDown}>
          <span className="truncate">{label}</span>
          <X className="size-3 text-muted-foreground" aria-hidden="true" />
        </Button>
      ) : (
        <JournalFilterPill label={label} selected={selected} compact description={description}
          onClick={onClick} onKeyDown={onKeyDown} />
      )}
    </JournalTagMenu>
  );
}

export default function LibraryJournal() {
  const [searchParams, setSearchParams] = useSearchParams();
  const authorId = searchParams.get("author");
  const seriesId = searchParams.get("series");
  const isScoped = Boolean(authorId || seriesId);
  const selectedEntryId = searchParams.get("entry");
  const requestedTab = journalTabs.find(({ value }) => value === searchParams.get("tab"));
  const scopedTab = authorId ? journalTabs[1] : seriesId ? journalTabs[2] : undefined;
  const { books, wishlistBooks, loading: booksLoading } = useBooksContext();
  const { authors } = useAuthorsContext();
  const { series } = useSeries();
  const [entries, setEntries] = useState<JournalTimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(emptyFilters);
  const [sort, setSort] = useState<JournalSort>("newest");
  const [tagsOpen, setTagsOpen] = useState(false);
  const [tagAction, setTagAction] = useState<(JournalTagAction & { trigger: HTMLElement | null }) | null>(null);
  const tagsDone = useRef<HTMLButtonElement>(null);
  const tagsTrigger = useRef<HTMLButtonElement>(null);
  const tagRefreshId = useRef(0);
  const [unresolvedEntryId, setUnresolvedEntryId] = useState<string | null>(null);
  const entryTextCache = useMemo(() => new WeakMap<ReturnType<typeof getManualJournalEntryRecord>, string>(), []);

  const legacyEntryId = requestedTab || scopedTab ? null : selectedEntryId;
  const linkedEntry = legacyEntryId ? entries.find((entry) => entry.sourceId === legacyEntryId) : undefined;
  const linkedTab = linkedEntry && journalTabs.find(({ entityType }) => entityType === linkedEntry.entityType);
  const activeTab = scopedTab ?? requestedTab ?? linkedTab ?? journalTabs[0];
  const resolvingEntryTab = Boolean(
    legacyEntryId && (linkedTab ? linkedTab.value !== "books" : unresolvedEntryId !== legacyEntryId),
  );

  useEffect(() => {
    setQuery("");
  }, [activeTab.value, authorId, seriesId]);

  useEffect(() => {
    const type = searchParams.get("tagAction");
    const [tag] = visibleJournalTags(searchParams.getAll("actionTag"));
    if ((type !== "edit" && type !== "delete") || !tag) return;
    setTagAction({ type, tag, trigger: null });
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("tagAction");
      next.delete("actionTag");
      return next;
    }, { replace: true, preventScrollReset: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (selectedEntryId) {
      setQuery("");
      setFilters(emptyFilters);
    }
  }, [selectedEntryId]);

  useEffect(() => {
    if (loading || !legacyEntryId) return;
    let cancelled = false;

    function openEntryTab(entry: JournalTimelineEntry | undefined) {
      if (cancelled) return;
      const tab = journalTabs.find(({ entityType }) => entityType === entry?.entityType);
      if (tab && tab.value !== "books") {
        setSearchParams((current) => {
          const next = new URLSearchParams(current);
          next.set("tab", tab.value);
          return next;
        }, { replace: true });
      } else if (!linkedEntry) {
        setUnresolvedEntryId(legacyEntryId);
      }
    }

    if (linkedEntry) openEntryTab(linkedEntry);
    else {
      // Older links may identify a reply without specifying its parent or tab.
      void fetchAllJournalEntriesForLinking()
        .then((allEntries) => openEntryTab(allEntries.find((entry) => entry.sourceId === legacyEntryId)))
        .catch(() => openEntryTab(undefined));
    }

    return () => { cancelled = true; };
  }, [legacyEntryId, linkedEntry, loading, setSearchParams]);

  useEffect(() => {
    let cancelled = false;

    async function loadEntries() {
      try {
        setLoading(true);
        setError(null);
        const journalEntries = await loadJournalEntries();
        if (!cancelled) setEntries(journalEntries);
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Failed to load journal entries");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadEntries();
    return () => {
      cancelled = true;
    };
  }, []);

  const booksById = useMemo(() => new Map(books.map((book) => [book.id, book])), [books]);
  const authorsById = useMemo(() => new Map(authors.map((author) => [author.id, author])), [authors]);
  const seriesById = useMemo(() => new Map(series.map((item) => [item.id, item])), [series]);
  const tagEntityNames = useMemo(() => ({
    Book: new Map([...books, ...wishlistBooks].map((book) => [book.id, book.title])),
    Author: new Map(authors.map((author) => [author.id, author.name])),
    Series: new Map(series.map((item) => [item.id, item.name])),
  }), [books, wishlistBooks, authors, series]);
  const seriesBooksById = useMemo(() => new Map(
    buildSeriesGroups([...books, ...wishlistBooks], series).map((group) => [group.seriesId, group.books]),
  ), [books, series, wishlistBooks]);
  const scopedEntries = useMemo(() => {
    if (authorId) return entries.filter((entry) => entry.entityType === "Author" && entry.entityId === authorId);
    if (seriesId) return entries.filter((entry) => entry.entityType === "Series" && entry.entityId === seriesId);
    return entries.filter((entry) => entry.entityType === activeTab.entityType &&
      (entry.entityType !== "Book" || booksById.has(entry.entityId)));
  }, [entries, booksById, authorId, seriesId, activeTab.entityType]);

  const terms = useMemo(() => query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean), [query]);
  const selectedTags = useMemo(() => visibleJournalTags(searchParams.getAll("tag")), [searchParams]);
  const selectedTagKeys = useMemo(() => new Set(selectedTags.map(journalTagKey)), [selectedTags]);
  const matchesEntry = useCallback((entry: ManualJournalTimelineEntry) => {
    const record = getManualJournalEntryRecord(entry);
    if (selectedTagKeys.size && !record.tags?.some((tag) => selectedTagKeys.has(journalTagKey(tag)))) return false;
    if (filters.type.length && !filters.type.includes(getJournalEntryTypeLabel(entry))) return false;
    if (filters.savedOnly && !record.is_favorite) return false;
    if (terms.length === 0) return true;

    let text = entryTextCache.get(record);
    if (text === undefined) {
      text = [noteMarkdownToText(record.content, { includeSpoilers: true }), record.attribution, ...visibleJournalTags(record.tags)]
        .join(" ").toLocaleLowerCase();
      entryTextCache.set(record, text);
    }
    const book = booksById.get(entry.entityId);
    const related = entry.entityType === "Book"
      ? [book?.title, ...(book?.authors ?? []), book?.series_id && seriesById.get(book.series_id)?.name]
      : [entry.entityType === "Author" ? authorsById.get(entry.entityId)?.name
        : entry.entityType === "Series" ? seriesById.get(entry.entityId)?.name : undefined];
    const searchable = [text, ...related].join(" ").toLocaleLowerCase();
    return terms.every((term) => searchable.includes(term));
  }, [selectedTagKeys, filters, terms, entryTextCache, booksById, authorsById, seriesById]);

  const getEntityPreview = useCallback(({ entityType, entityId }: ManualJournalTimelineEntry) => {
    if (entityType === "Book") {
      const book = booksById.get(entityId);
      if (!book) return;
      return {
        href: `/books/${encodeURIComponent(book.id)}`,
        title: book.title,
        thumbnail: <BookCover src={book.cover_url} title={book.title} decorative />,
      };
    }

    if (entityType === "Series") {
      const item = seriesById.get(entityId);
      if (!item) return;
      return {
        href: buildSeriesDetailPath(item.id),
        title: item.name,
        thumbnail: <SeriesCoverStack compact books={seriesBooksById.get(item.id) ?? []}
          fallback={{ title: item.name, cover_url: item.cover_url }} />,
      };
    }

    if (entityType !== "Author") return;
    const author = authorsById.get(entityId);
    if (!author) return;
    return {
      href: buildAuthorDetailPath(author.id),
      title: author.name,
      thumbnail: <AuthorPhoto name={author.name} photoUrl={author.photo_url} loading="lazy"
        className="grid aspect-square place-items-center overflow-hidden rounded-full bg-muted text-sm font-semibold text-muted-foreground" />,
    };
  }, [authorsById, booksById, seriesBooksById, seriesById]);

  function changeTagFilters(update: (tags: string[]) => string[]) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("tag");
      visibleJournalTags(update(visibleJournalTags(current.getAll("tag")))).forEach((tag) => next.append("tag", tag));
      return next;
    }, { replace: true, preventScrollReset: true });
  }

  function toggleTagFilter(tag: string) {
    const key = journalTagKey(tag);
    changeTagFilters((current) => current.some((value) => journalTagKey(value) === key)
      ? current.filter((value) => journalTagKey(value) !== key)
      : [...current, tag]);
  }

  const tagFilterActive = selectedTagKeys.size > 0;
  const constrained = terms.length > 0 || filters.type.length > 0 || filters.savedOnly || tagFilterActive;
  const listView = useMemo<NonNullable<React.ComponentProps<typeof JournalTimeline>["listView"]>>(() => ({
    matchesEntry: constrained ? matchesEntry : undefined,
    matchesReply: filters.savedOnly || tagFilterActive ? matchesEntry : undefined,
    compareEntries: sort === "newest" ? undefined : (left: ManualJournalTimelineEntry, right: ManualJournalTimelineEntry) => {
      if (sort === "oldest") return left.createdAt.localeCompare(right.createdAt);
      return getManualJournalEntryRecord(right).created_at.localeCompare(getManualJournalEntryRecord(left).created_at);
    },
    tagFilterActive,
    getEntityPreview,
  }), [constrained, filters.savedOnly, getEntityPreview, matchesEntry, sort, tagFilterActive]);

  function changeTab(tab: string) {
    const next = new URLSearchParams();
    if (tab !== "books") next.set("tab", tab);
    selectedTags.forEach((tag) => next.append("tag", tag));
    setSearchParams(next);
  }

  function closeTagAction() {
    if (tagAction?.type === "edit") setTagsOpen(true);
    setTagAction(null);
  }

  function handleTagSaved(previousTag: string, tag: string | null) {
    closeTagAction();
    const previousKey = journalTagKey(previousTag);
    if (selectedTagKeys.has(previousKey)) {
      changeTagFilters((current) => current.flatMap((value) =>
        journalTagKey(value) === previousKey ? tag ? [tag] : [] : [value],
      ));
    }
    const refreshId = ++tagRefreshId.current;
    void loadJournalEntries().then(
      (journalEntries) => {
        if (refreshId !== tagRefreshId.current) return;
        setEntries(journalEntries);
        setError(null);
      },
      () => {
        if (refreshId === tagRefreshId.current) setError("Tag changes were saved. Reload Journal to see them.");
      },
    );
  }

  function openTagAction(action: JournalTagAction, trigger: HTMLElement | null) {
    setTagAction({ ...action, trigger });
  }

  const tagDialogProps = tagAction && {
    tag: tagAction.tag,
    onClose: closeTagAction,
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      const trigger = tagAction.trigger;
      const fallback = tagsDone.current ?? tagsTrigger.current;
      const returnsToTags = tagsOpen || tagAction.type === "edit";
      const canRestoreTrigger = trigger?.isConnected && (!returnsToTags || trigger.closest('[data-slot="dialog-content"]'));
      (canRestoreTrigger ? trigger : fallback)?.focus();
    },
    onSaved: (tag: string | null) => handleTagSaved(tagAction.tag, tag),
  };

  return (
    <Tabs.Root className="rj-library-tab-layout rj-journal-tab-layout mr-auto max-w-5xl"
      value={activeTab.value} activationMode="manual" onValueChange={changeTab}>
      <div className="mb-5">
        <AppHeading level={1}>Journal</AppHeading>
      </div>
      <CollectionTabList label="Journal entries" tabs={journalTabs} highlighted={activeTab.value} />

      <Tabs.Content value={activeTab.value}>
        {isScoped && (
          <Button type="button" variant="link" size="sm" className="mb-3 px-0"
            onClick={() => changeTab(activeTab.value)}>
            {authorId ? "Show all author entries" : "Show all series entries"}
          </Button>
        )}
        {error && (
          <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {loading || (activeTab.value === "books" && booksLoading) || resolvingEntryTab ? (
          <LoadingIndicator />
        ) : (
          <CollectionSearch collection="Journal" query={query} onQueryChange={setQuery}>
            {({ desktopSearch }) => (
              <div className="rj-library-preview rj-journal-panel mr-auto max-w-5xl">
                <JournalTimeline
                  entries={scopedEntries}
                  layout="list"
                  listView={listView}
                  renderListControls={(tagOptions) => (
                    <>
                      <div className="rj-library-search-toolbar mb-5">{desktopSearch}</div>
                      <div className="mb-5 flex flex-wrap items-center gap-2">
                        <div role="group" aria-label="Filter by entry type" className="flex flex-wrap gap-2">
                          {entryTypeOptions.map((type) => (
                            <JournalFilterPill key={type} label={type} selected={filters.type.includes(type)}
                              onClick={() => setFilters((current) => ({
                                ...current,
                                type: current.type.includes(type) ? current.type.filter((item) => item !== type) : [...current.type, type],
                              }))} />
                          ))}
                        </div>
                        <Button type="button" variant={filters.savedOnly ? "secondary" : "outline"} size="xs"
                          aria-pressed={filters.savedOnly} className="min-h-9! motion-reduce:transition-none"
                          onClick={() => setFilters((current) => ({ ...current, savedOnly: !current.savedOnly }))}>
                          <Bookmark aria-hidden="true" className={filters.savedOnly ? "fill-current" : undefined} /> Saved
                        </Button>
                      </div>
                      <div className="rj-library-books-toolbar">
                        <LibrarySortControl value={sort} onChange={setSort} options={sortOptions} />
                        <Dialog open={tagsOpen} onOpenChange={setTagsOpen}>
                          <DialogTrigger asChild>
                            <Button ref={tagsTrigger} type="button" variant="outline" size="icon-lg" className="rj-books-filter-trigger"
                              data-active={tagFilterActive || undefined}
                              aria-label={tagFilterActive ? `Tags, ${selectedTags.length} selected` : "Tags"}>
                              <Tags aria-hidden="true" className="size-5" />
                              {tagFilterActive && <span className="rj-books-filter-count" aria-hidden="true">{selectedTags.length}</span>}
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="rj-redesign rj-books-filter-dialog sm:max-w-lg">
                            <DialogHeader>
                              <DialogTitle infoLabel="How to use tags"
                                info="Tap a tag to filter. Press and hold or right-click to edit or delete it.">Tags</DialogTitle>
                            </DialogHeader>
                            <div className="rj-books-filter-groups">
                              {tagOptions === null ? (
                                <p className="text-sm text-muted-foreground" role="status">Loading tags…</p>
                              ) : tagOptions.length === 0 ? (
                                <p className="text-sm text-muted-foreground">No tags yet.</p>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  {tagOptions.map((tag) => (
                                    <JournalTagPill key={journalTagKey(tag)} tag={tag}
                                      selected={selectedTagKeys.has(journalTagKey(tag))}
                                      onToggle={() => toggleTagFilter(tag)} onAction={openTagAction} />
                                  ))}
                                </div>
                              )}
                            </div>
                            <DialogFooter className="rj-books-filter-footer">
                              {tagFilterActive && (
                                <Button type="button" variant="outline"
                                  onClick={() => changeTagFilters(() => [])}>Clear tags</Button>
                              )}
                              <DialogClose asChild><Button ref={tagsDone} type="button" className="ml-auto rounded-full">Done</Button></DialogClose>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>
                      </div>
                      {tagFilterActive && (
                        <div className="mb-4 flex flex-wrap items-center gap-2">
                          {selectedTags.map((tag) => (
                            <JournalTagPill key={journalTagKey(tag)} tag={tag} selected applied
                              onToggle={() => toggleTagFilter(tag)} onAction={openTagAction} />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  selectedEntryId={selectedEntryId}
                  emptyMessage={constrained ? (
                    <div className="space-y-3">
                      <p role="status">No journal entries match.</p>
                      {terms.length > 0 && <Button type="button" variant="outline" onClick={() => setQuery("")}>Clear search</Button>}
                    </div>
                  ) : activeTab.value === "standalone" ? "No standalone entries yet." : "No journal entries yet."}
                  onEntryCreated={(entry) => setEntries((current) => sortJournalEntries([entry, ...current]))}
                  onEntryUpdated={(entry) =>
                    setEntries((current) => sortJournalEntries([entry, ...current.filter((item) => item.id !== entry.id)]))
                  }
                  onEntryDeleted={(entry) => setEntries((current) => current.filter((item) => item.id !== entry.id))}
                />
              </div>
            )}
          </CollectionSearch>
        )}
      </Tabs.Content>
      {tagDialogProps && (tagAction?.type === "edit"
        ? <EditJournalTagDialog {...tagDialogProps} names={tagEntityNames} />
        : <DeleteJournalTagDialog {...tagDialogProps} />)}
    </Tabs.Root>
  );
}
