import { useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Shuffle, Sparkles } from "lucide-react";
import { BookCover } from "@/components/reading-journal";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useGenresContext } from "@/context/GenresContext";
import { formatGenrePathForDisplay, getGenrePathLabel, isGenreRoot } from "@/lib/genreTree";
import { drawNextRead, getNextReadCandidates, getPersonalizedNextReadGroups } from "@/lib/nextRead";
import type { Book } from "@/types";

type PickMode = "random" | "personalized";
type Pick = NonNullable<ReturnType<typeof drawNextRead>>;

export default function NextReadPicker({ books, onMove, disabled }: {
  books: Book[];
  onMove: (bookId: string) => Promise<void>;
  disabled?: boolean;
}) {
  const navigate = useNavigate();
  const { genres, loading: genresLoading, error: genresError, reload: reloadGenres } = useGenresContext();
  const [open, setOpen] = useState(false);
  const [genreId, setGenreId] = useState("");
  const [pageLimit, setPageLimit] = useState("");
  const [attempt, setAttempt] = useState<{ mode: PickMode; pick: Pick | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const filtersSummary = useRef<HTMLElement>(null);
  const pageErrorId = useId();

  const pageText = pageLimit.trim();
  const maxPages = pageText ? Number(pageText) : null;
  const invalidPages = maxPages !== null && (!/^\d+$/.test(pageText) || !Number.isSafeInteger(maxPages) || maxPages < 1);
  const hasToReadBooks = books.some(book => book.status === "To Read");
  const candidates = useMemo(
    () => open && !invalidPages ? getNextReadCandidates(books, genres, genreId, maxPages) : [],
    [open, invalidPages, books, genres, genreId, maxPages],
  );
  const personalizedGroups = useMemo(
    () => candidates.length ? getPersonalizedNextReadGroups(books, genres, candidates) : [],
    [books, genres, candidates],
  );
  const genreOptions = useMemo(() => open ? genres.filter(genre => !isGenreRoot(genre))
    .map(genre => ({ id: genre.id, label: formatGenrePathForDisplay(getGenrePathLabel(genre.id, genres)) }))
    .sort((a, b) => a.label.localeCompare(b.label)) : [], [open, genres]);
  const selectedBook = candidates.find(book => book.id === attempt?.pick?.book.id);
  const randomGroups = [{ genreName: null, books: candidates }];
  const cannotDraw = saving || candidates.length === 0;
  const noFilterMatches = hasToReadBooks && !invalidPages && candidates.length === 0;

  function clearSuggestion() {
    setAttempt(null);
    setSaveError("");
  }

  function clearFilters() {
    setGenreId("");
    setPageLimit("");
    clearSuggestion();
  }

  function changeOpen(nextOpen: boolean) {
    if (saving) return;
    if (nextOpen) {
      clearFilters();
      setAnnouncement("");
    }
    setOpen(nextOpen);
  }

  function pickBook(mode: PickMode) {
    const groups = mode === "personalized" ? personalizedGroups : randomGroups;
    setAttempt({ mode, pick: drawNextRead(groups) });
    setSaveError("");
  }

  async function moveToUpNext() {
    if (!selectedBook || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      await onMove(selectedBook.id);
      setOpen(false);
      setAnnouncement(`${selectedBook.title} moved to Up Next.`);
    } catch {
      setSaveError("Couldn’t move this book to Up Next. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" disabled={disabled}><Shuffle aria-hidden="true" />Pick a book</Button>
      </DialogTrigger>
      <span className="sr-only" role="status">{announcement}</span>
      <DialogContent className="sm:max-w-md" closeDisabled={saving}
        onEscapeKeyDown={event => { if (saving) event.preventDefault(); }}
        onPointerDownOutside={event => { if (saving) event.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>Pick a book</DialogTitle>
          <DialogDescription>Draw a book from your To Read shelf or get a pick based on genres you’ve enjoyed.</DialogDescription>
        </DialogHeader>

        {hasToReadBooks ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => pickBook("random")} disabled={cannotDraw}>
                <Shuffle aria-hidden="true" />Surprise me
              </Button>
              <Button type="button" variant="outline" onClick={() => pickBook("personalized")}
                disabled={cannotDraw || genresLoading || Boolean(genresError)}>
                <Sparkles aria-hidden="true" />Pick for me
              </Button>
            </div>

            {genresLoading && <p className="text-muted-foreground" role="status">Loading genres…</p>}
            {genresError && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-muted-foreground" role="status">Couldn’t load genres for personalized picks.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void reloadGenres()} disabled={saving}>Retry</Button>
              </div>
            )}

            <details className="rounded-lg border border-border">
              <summary ref={filtersSummary} className="cursor-pointer rounded-lg px-3 py-2.5 font-medium focus-visible:outline-2 focus-visible:outline-ring">
                Filters{(genreId || pageText) && " (applied)"}
              </summary>
              <div className="grid grid-cols-1 gap-3 border-t border-border p-3">
                <label className="grid min-w-0 grid-cols-1 content-start gap-1.5">
                  Genre
                  <NativeSelect className="h-9 min-h-0 w-full sm:text-sm" value={genreId}
                    onChange={event => { setGenreId(event.target.value); clearSuggestion(); }}
                    disabled={saving || genresLoading || genreOptions.length === 0}>
                    <option value="">Any genre</option>
                    {genreOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                  </NativeSelect>
                </label>
                <label className="grid min-w-0 content-start gap-1.5">
                  Maximum pages
                  <Input inputMode="numeric" placeholder="Any length" value={pageLimit}
                    onChange={event => { setPageLimit(event.target.value); clearSuggestion(); }} disabled={saving}
                    aria-invalid={invalidPages || undefined} aria-describedby={invalidPages ? pageErrorId : undefined} />
                  {invalidPages && <span id={pageErrorId} className="text-destructive" role="alert">Enter a positive whole number.</span>}
                </label>
              </div>
            </details>

            {noFilterMatches && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-muted-foreground" role="status">No To Read books match these filters.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => {
                  clearFilters();
                  filtersSummary.current?.focus();
                }}>Clear filters</Button>
              </div>
            )}
            {attempt?.mode === "personalized" && !attempt.pick && !noFilterMatches && (
              <p className="text-muted-foreground" role="status">
                None of these books match genres you’ve enjoyed. Try Surprise me with the same filters.
              </p>
            )}
            {selectedBook && (
              <div className="grid gap-3 border-t border-border pt-4">
                <div className="flex items-start gap-4" role="status" aria-atomic="true">
                  <BookCover src={selectedBook.cover_url} title={selectedBook.title} size="sm" className="shrink-0" decorative />
                  <div className="min-w-0 wrap-break-word">
                    <h3 className="font-heading text-lg font-medium leading-tight">{selectedBook.title}</h3>
                    <p className="text-muted-foreground">{selectedBook.authors.join(", ")}</p>
                    {Boolean(selectedBook.total_pages) && <p className="text-muted-foreground">{selectedBook.total_pages} pages</p>}
                    {attempt?.pick?.genreName && (
                      <p className="mt-1.5">You’ve enjoyed books in {attempt.pick.genreName}, based on your ratings.</p>
                    )}
                  </div>
                </div>
                {saveError && <p className="text-destructive" role="alert">{saveError}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={() => void moveToUpNext()} aria-disabled={saving}>
                    {saving ? "Moving…" : "Move to Up Next"}
                  </Button>
                  <Button type="button" variant="outline" disabled={saving} onClick={() => {
                    setOpen(false);
                    navigate(`/books/${encodeURIComponent(selectedBook.id)}`);
                  }}>
                    View book
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : <p className="text-muted-foreground">You don’t have any books marked To Read yet.</p>}
      </DialogContent>
    </Dialog>
  );
}
