import { useId, useMemo, useState, type Ref } from "react";
import { Layers } from "lucide-react";
import { AuthorPhoto } from "@/components/AuthorPhoto";
import { BookCover } from "@/components/reading-journal/BookCover";
import { Label } from "@/components/ui/label";
import { SearchPickerInput, searchPickerResultsClassName, searchPickerRowClassName } from "@/components/ui/search-picker";
import type { Author, Book, JournalEntityType, JournalScopeType, Series } from "@/types";

export type JournalEntryTarget = { type: JournalScopeType; id: string };

const groups = [
  { type: "Book", label: "Books" },
  { type: "Series", label: "Series" },
  { type: "Author", label: "Authors" },
] as const;

type TargetOption = { id: string; name: string; image?: string | null; detail?: string };

function TargetArtwork({ type, option }: { type: JournalEntityType; option: TargetOption }) {
  if (type === "Book") return <BookCover src={option.image} title={option.name} className="w-8 shrink-0" decorative />;
  if (type === "Author") return <AuthorPhoto name={option.name} photoUrl={option.image} loading="lazy"
    className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs text-muted-foreground" />;
  return <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground" aria-hidden="true">
    <Layers className="size-4" />
  </span>;
}

export function JournalEntryTargetPicker({ books, series, authors, value, onChange, restrictTo, disabled, error, searchRef }: {
  books: readonly Book[];
  series: readonly Series[];
  authors: readonly Author[];
  value: JournalEntryTarget;
  onChange: (target: JournalEntryTarget) => void;
  restrictTo?: JournalEntityType;
  disabled?: boolean;
  error?: string;
  searchRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const options = useMemo(() => {
    const byName = (a: TargetOption, b: TargetOption) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
    return {
      Book: books.map((book): TargetOption => ({
        id: book.id, name: book.title, image: book.cover_url, detail: book.authors.join(", "),
      })).sort(byName),
      Series: series.map((item): TargetOption => ({ id: item.id, name: item.name })).sort(byName),
      Author: authors.map((author): TargetOption => ({
        id: author.id, name: author.name, image: author.photo_url,
      })).sort(byName),
    };
  }, [books, series, authors]);
  const selected = value.type === "Standalone" ? undefined : options[value.type].find((option) => option.id === value.id);
  const needle = query.trim().toLocaleLowerCase();
  const resultGroups = groups
    .filter(({ type }) => !restrictTo || type === restrictTo)
    .map((group) => ({
      ...group,
      results: options[group.type].filter((option) => `${option.name} ${option.detail ?? ""}`.toLocaleLowerCase().includes(needle)),
    }))
    .filter(({ results }) => results.length);
  const searchableItems = restrictTo ? groups.find(({ type }) => type === restrictTo)?.label.toLowerCase() : "books, series, and authors";

  return (
    <div className="min-w-0 space-y-2">
      {disabled ? <p className="text-sm font-medium">Linked to</p> : <Label htmlFor={id}>Linked to{restrictTo ? " *" : ""}</Label>}
      {value.type === "Standalone" ? <p className="text-sm text-muted-foreground">Standalone</p> : value.id && (
        <p className="break-words text-sm">
          <span className="font-medium">{selected?.name ?? "Selected item"}</span>
          <span className="text-muted-foreground"> · {value.type}</span>
        </p>
      )}
      {!disabled && (
        <>
          <SearchPickerInput id={id} inputRef={searchRef} placeholder={`Search ${searchableItems}`} value={query}
            aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => setQuery(event.currentTarget.value)} />
          {resultGroups.length ? (
            <div role="group" aria-label="Linked item">
              <ul aria-label={needle ? "Link search results" : `Available ${searchableItems}`}
                className={searchPickerResultsClassName}>
                {resultGroups.map(({ type, label, results }) => (
                  <li key={type}>
                    <p className="px-2 py-1 text-xs font-medium text-muted-foreground">{label}</p>
                    <ul aria-label={label}>
                      {results.map((option) => (
                        <li key={option.id}>
                          <button type="button" className={`${searchPickerRowClassName} w-full text-left`}
                            aria-pressed={value.type === type && value.id === option.id}
                            onClick={() => onChange(value.type === type && value.id === option.id
                              ? { type: restrictTo ?? "Standalone", id: "" }
                              : { type, id: option.id })}>
                            <span aria-hidden="true" className="grid size-[18px] shrink-0 place-items-center rounded-full border border-current">
                              {value.type === type && value.id === option.id && <span className="size-2 rounded-full bg-primary" />}
                            </span>
                            <TargetArtwork type={type} option={option} />
                            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                              <span className="block text-sm font-medium">{option.name}</span>
                              {option.detail && <span className="block text-xs text-muted-foreground">{option.detail}</span>}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" role="status">
              {needle ? `No matching ${searchableItems}.` : `No ${searchableItems} available.`}
            </p>
          )}
        </>
      )}
      {error && <p id={`${id}-error`} className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
