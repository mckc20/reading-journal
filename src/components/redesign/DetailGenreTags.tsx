import { useMemo } from "react";
import { Link } from "react-router-dom";
import { buildGenreDetailPath } from "@/components/LinkedMetadata";
import { useGenresContext } from "@/context/GenresContext";
import {
  buildGenreSlugLookup,
  flattenGenreTree,
  formatGenrePathForDisplay,
  getSelectedGenreTags,
  normalizeGenreName,
} from "@/lib/genreTree";
import type { Book } from "@/types";

type BookGenres = Pick<Book, "selected_genres" | "genres">;
type GenreTag = { label: string; id?: string };
type DetailGenreTagsProps = { book: BookGenres } | { books: BookGenres[]; limit?: number } | { labels: string[] };

function genreKey(label: string) {
  return normalizeGenreName(label).toLocaleLowerCase();
}

function getBookTags(book: BookGenres): GenreTag[] {
  const selectedGenres = getSelectedGenreTags(book.selected_genres ?? []);
  return selectedGenres.length
    ? selectedGenres.map(({ id, name }) => ({ id, label: name }))
    : (book.genres ?? []).map((label) => ({ label }));
}

export function DetailGenreTags(props: DetailGenreTagsProps) {
  const { genres, tree } = useGenresContext();
  const { slugById } = useMemo(() => buildGenreSlugLookup(genres), [genres]);
  const genreNodes = useMemo(() => flattenGenreTree(tree), [tree]);

  function resolveTag(tag: GenreTag): GenreTag {
    if (tag.id) return tag;

    const label = genreKey(tag.label);
    const matches = genreNodes.filter((genre) => genreKey(genre.name) === label || genreKey(genre.pathLabel) === label);
    return {
      id: matches.length === 1 ? matches[0].id : undefined,
      label: formatGenrePathForDisplay(tag.label.trim()),
    };
  }

  let tags: GenreTag[];
  if ("books" in props) {
    const counts = new Map<string, { tag: GenreTag; count: number }>();
    for (const book of props.books) {
      const bookTags = getBookTags(book).map(resolveTag);
      const uniqueTags = new Map(bookTags.map((tag) => [tag.id ?? genreKey(tag.label), tag]));
      for (const [key, tag] of uniqueTags) {
        if (!tag.label) continue;
        const entry = counts.get(key);
        counts.set(key, { tag: entry?.tag ?? tag, count: (entry?.count ?? 0) + 1 });
      }
    }
    tags = [...counts.values()]
      .sort((a, b) => b.count - a.count || a.tag.label.localeCompare(b.tag.label, undefined, { sensitivity: "base", numeric: true }))
      .slice(0, props.limit)
      .map(({ tag }) => tag);
  } else {
    const sourceTags = "book" in props ? getBookTags(props.book) : props.labels.map((label) => ({ label }));
    tags = sourceTags.map(resolveTag);
  }

  const pills = new Map(tags.filter(({ label }) => label).map((tag) => [`${tag.id ?? ""}:${tag.label}`, tag]));
  if (pills.size === 0) return null;
  return (
    <div className="rj-detail-tags">
      {[...pills].map(([key, { id, label }]) => id
        ? <Link key={key} to={buildGenreDetailPath(slugById.get(id) ?? id)}>{label}</Link>
        : <span key={key}>{label}</span>)}
    </div>
  );
}
