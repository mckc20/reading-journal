import type { Book, Genre } from "../types";
import { getFavoriteGenres, getMainGenreCollection } from "./genreCollection";
import { getBooksForGenreSubtree } from "./genreTree";

export function getNextReadCandidates(
  books: Book[],
  genres: Genre[],
  genreId: string,
  maxPages: number | null,
): Book[] {
  const eligible = books.filter(book => book.status === "To Read" && (
    maxPages === null || (typeof book.total_pages === "number" && book.total_pages > 0 && book.total_pages <= maxPages)
  ));
  return genreId ? getBooksForGenreSubtree(eligible, genreId, genres) : eligible;
}

export function getPersonalizedNextReadGroups(books: Book[], genres: Genre[], candidates: Book[]) {
  const candidateIds = new Set(candidates.map(book => book.id));
  const matchingGenres = getMainGenreCollection(genres, books)
    .filter(entry => entry.enjoymentScore > 0)
    .map(entry => ({ ...entry, books: entry.books.filter(book => candidateIds.has(book.id)) }))
    .filter(entry => entry.books.length > 0);
  return getFavoriteGenres(matchingGenres).map(entry => ({ genreName: entry.genre.name, books: entry.books }));
}

export interface NextReadGroup {
  genreName: string | null;
  books: Book[];
}

export function drawNextRead(groups: NextReadGroup[], random = Math.random) {
  const group = groups.find(group => group.books.length > 0);
  if (!group) return null;
  return {
    book: group.books[Math.floor(random() * group.books.length)],
    genreName: group.genreName,
  };
}
