import { useMemo } from "react";
import { Link } from "react-router-dom";
import { SeriesCoverStack, type SeriesCoverBook } from "@/components/redesign/SeriesCoverStack";
import { getSeriesAuthors, sortSeriesBooks } from "@/lib/seriesDetails";
import { BookOpen, Layers3, UserRound } from "lucide-react";
import { StatCard } from "@/components/design/IllustratedStatCard";
import { getGenreArtwork } from "@/lib/genreMetadata";
import { buildGenreSlugLookup, slugifyGenreName } from "@/lib/genreTree";
import { useAuthorsContext } from "@/context/AuthorsContext";
import { useBooksContext } from "@/context/BooksContext";
import { useGenresContext } from "@/context/GenresContext";
import { useSeries } from "@/hooks/useSeries";
import type { ProfileFavorites, ProfileFavoriteStats } from "@/types";

export const favoriteFields = [
  { field: "favorite_author_id", nameField: "favorite_author_name", label: "Author", stat: "author" },
  { field: "favorite_series_id", nameField: "favorite_series_name", label: "Series", stat: "series" },
  { field: "favorite_genre_id", nameField: "favorite_genre_name", label: "Genre", stat: "genre" },
  { field: "favorite_book_id", nameField: "favorite_book_name", label: "Book", stat: "book" },
] as const;

export function useFavoriteOptions() {
  const { authors, loading: authorsLoading } = useAuthorsContext();
  const { books, loading: booksLoading } = useBooksContext();
  const { genres, loading: genresLoading } = useGenresContext();
  const { series, loading: seriesLoading } = useSeries();
  return useMemo(() => ({
    favorite_author_id: { choices: authors.map(({ id, name, photo_url }) => ({ id, name, image: photo_url })), loading: authorsLoading },
    favorite_series_id: { choices: series.filter((item) => !item.is_wishlist_only).map(({ id, name, cover_url }) => ({ id, name, image: cover_url })), loading: seriesLoading },
    favorite_genre_id: { choices: genres, loading: genresLoading },
    favorite_book_id: { choices: books.map(({ id, title, cover_url }) => ({ id, name: title, image: cover_url })), loading: booksLoading },
  }), [authors, authorsLoading, books, booksLoading, genres, genresLoading, series, seriesLoading]);
}

function resolveFavorite<T extends { id: string; name: string }>(choices: readonly T[], id?: string | null, name?: string | null): T | undefined {
  if (id) return choices.find((choice) => choice.id === id);
  if (!name) return;
  const matches = choices.filter((choice) => choice.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  return matches.length === 1 ? matches[0] : undefined;
}

export function ProfileFavoriteStatsSection({ favorites, onOpenDetail }: { favorites: ProfileFavorites; onOpenDetail?: () => void }) {
  const options = useFavoriteOptions();
  const { books } = useBooksContext();
  const genres = options.favorite_genre_id.choices;
  const { slugById } = useMemo(() => buildGenreSlugLookup(genres), [genres]);
  const author = resolveFavorite(options.favorite_author_id.choices, favorites.favorite_author_id, favorites.favorite_author_name);
  const series = resolveFavorite(options.favorite_series_id.choices, favorites.favorite_series_id, favorites.favorite_series_name);
  const genre = resolveFavorite(genres, favorites.favorite_genre_id, favorites.favorite_genre_name);
  const pickedBook = resolveFavorite(options.favorite_book_id.choices, favorites.favorite_book_id, favorites.favorite_book_name);
  const book = books.find(({ id }) => id === pickedBook?.id);
  const seriesBooks = series ? sortSeriesBooks(books.filter(({ series_id }) => series_id === series.id)) : [];
  const stats: ProfileFavoriteStats = {
    author: author?.name ?? favorites.favorite_author_name,
    author_photo_url: author?.image,
    series: series?.name ?? favorites.favorite_series_name,
    series_cover_url: series?.image,
    series_authors: getSeriesAuthors(seriesBooks),
    genre: genre?.name ?? favorites.favorite_genre_name,
    genre_slug: genre && slugById.get(genre.id),
    book: book?.title ?? favorites.favorite_book_name,
    book_cover_url: book?.cover_url,
    book_authors: book?.authors,
  };
  const links = {
    author: author && `/authors/${encodeURIComponent(author.id)}`,
    series: series && `/series/${encodeURIComponent(series.id)}`,
    genre: genre && `/genres/${encodeURIComponent(slugById.get(genre.id) ?? genre.id)}`,
    book: book && `/books/${encodeURIComponent(book.id)}`,
  };
  return (
    <FavoriteStats stats={stats} links={links} seriesBooks={seriesBooks} onOpenDetail={onOpenDetail} showEmpty />
  );
}

export function FavoriteStats({ stats, links, seriesBooks, onOpenDetail, showEmpty = false }: {
  stats: ProfileFavoriteStats;
  links?: Partial<Record<"book" | "author" | "series" | "genre", string>>;
  seriesBooks?: readonly SeriesCoverBook[];
  onOpenDetail?: () => void;
  showEmpty?: boolean;
}) {
  const genreSlug = stats.genre_slug ?? (stats.genre ? slugifyGenreName(stats.genre) : "");
  const volumeCovers = seriesBooks ?? (stats.series_book_cover_urls ?? []).map((cover_url) => ({ title: "", cover_url }));
  const seriesArtwork = stats.series && (stats.series_cover_url || volumeCovers.some(({ cover_url }) => cover_url)) ? (
    <div className="w-24 shrink-0 self-center">
      <SeriesCoverStack
        books={volumeCovers}
        fallback={{ title: stats.series, cover_url: stats.series_cover_url }}
        compact
      />
    </div>
  ) : undefined;
  const cards = [
    { label: "Favorite author", value: stats.author, href: links?.author, icon: UserRound, tone: "time", coverUrl: stats.author_photo_url, portrait: true },
    { label: "Favorite series", value: stats.series, href: links?.series, icon: Layers3, tone: "pages", detail: stats.series_authors?.join(", "), artwork: seriesArtwork },
    { label: "Favorite genre", value: stats.genre, href: links?.genre, icon: getGenreArtwork(genreSlug).illustration, tone: "achievement" },
    { label: "Favorite book", value: stats.book, href: links?.book, icon: BookOpen, tone: "reading", coverUrl: stats.book_cover_url, detail: stats.book_authors?.join(", ") },
  ] as const;
  const visibleCards = cards.filter(({ value }) => showEmpty || value);
  if (visibleCards.length === 0) return null;

  return (
    <section className="@container space-y-3">
      <div>
        <h2 className="text-base font-semibold">Favorite Stats</h2>
      </div>
      <div className="grid gap-3 @min-[34rem]:grid-cols-2">
        {visibleCards.map(({ label, value, href, ...card }) => (
          <StatCard key={label} label={label} value={href ? (
            <Link to={href} onClick={(event) => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onOpenDetail?.();
            }} className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">{value}</Link>
          ) : value || "Not set"} {...card} />
        ))}
      </div>
    </section>
  );
}
