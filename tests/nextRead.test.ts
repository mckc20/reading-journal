import assert from "node:assert/strict";
import test from "node:test";
import { drawNextRead, getNextReadCandidates, getPersonalizedNextReadGroups } from "../src/lib/nextRead";
import type { Book, Genre } from "../src/types";

const genre = (id: string, name: string, parent_id: string | null = null): Genre => ({
  id, name, parent_id, is_system: true, created_at: "2026-01-01", updated_at: "2026-01-01",
});
const genres = [genre("fiction", "Fiction"), genre("fantasy", "Fantasy", "fiction"),
  genre("epic", "Epic Fantasy", "fantasy"), genre("mystery", "Mystery", "fiction"),
  genre("romance", "Romance", "fiction")];
const book = (id: string, changes: Partial<Book> = {}): Book => ({
  id, title: id, authors: [], status: "To Read", is_favorite: false,
  user_id: "reader", created_at: "2026-01-01", ...changes,
});

test("the picker only draws To Read books and combines genre branches with an inclusive page limit", () => {
  const books = [
    book("epic", { genre_ids: ["fantasy", "epic"], total_pages: 250 }),
    book("long", { genre_ids: ["fantasy"], total_pages: 251 }),
    book("unknown-length", { genre_ids: ["fantasy"] }),
    book("unknown-genre", { total_pages: 150 }),
    book("mystery", { genre_ids: ["mystery"], total_pages: 100 }),
    ...(["Up Next", "Reading", "Paused", "Finished", "DNF", "Wishlist"] as const)
      .map(status => book(status, { status, genre_ids: ["epic"], total_pages: 200 })),
  ];
  assert.deepEqual(getNextReadCandidates(books, genres, "", null).map(item => item.id),
    ["epic", "long", "unknown-length", "unknown-genre", "mystery"]);
  assert.deepEqual(getNextReadCandidates(books, genres, "fantasy", null).map(item => item.id),
    ["epic", "long", "unknown-length"]);
  assert.deepEqual(getNextReadCandidates(books, genres, "fantasy", 250).map(item => item.id), ["epic"]);
  assert.deepEqual(getNextReadCandidates(books, genres, "fantasy", 249), []);
});

test("a random draw handles empty, single-book, and multiple-book pools", () => {
  const first = book("first");
  const second = book("second");
  const groups = [{ genreName: null, books: [first, second] }];
  assert.equal(drawNextRead(groups, () => 0)?.book, first);
  assert.equal(drawNextRead(groups, () => 0.5)?.book, second);
  assert.equal(drawNextRead([{ genreName: null, books: [first] }], () => 0)?.book, first);
  assert.equal(drawNextRead([]), null);
});

test("a personalized draw uses the highest-ranked positive genre with eligible books", () => {
  const epic = book("epic-pick", { genre_ids: ["epic"] });
  const mystery = book("mystery-pick", { genre_ids: ["mystery"] });
  const romance = book("romance-pick", { genre_ids: ["romance"], rating: 5 });
  const books = [
    epic, mystery, romance,
    book("rated-epic", { status: "Finished", genre_ids: ["epic"], rating: 5 }),
    book("rated-mystery", { status: "Finished", genre_ids: ["mystery"], rating: 4 }),
    book("neutral-romance", { status: "Finished", genre_ids: ["romance"], rating: 3 }),
    book("unrated-romance", { status: "Finished", genre_ids: ["romance"] }),
  ];
  const groups = getPersonalizedNextReadGroups(books, genres, getNextReadCandidates(books, genres, "", null));
  assert.deepEqual(drawNextRead(groups, () => 0), { book: epic, genreName: "Fantasy" });
  assert.deepEqual(getPersonalizedNextReadGroups(books, genres, [mystery]), [{ genreName: "Mystery", books: [mystery] }]);

  const filtered = getNextReadCandidates(books, genres, "romance", null);
  assert.deepEqual(getPersonalizedNextReadGroups(books, genres, filtered), []);
  assert.deepEqual(drawNextRead([{ genreName: null, books: filtered }], () => 0),
    { book: romance, genreName: null });
});

test("positive genres beyond the five displayed favorites can still supply a pick", () => {
  const extraGenres = Array.from({ length: 5 }, (_, index) => genre(`favorite-${index}`, `Favorite ${index}`, "fiction"));
  const catalog = [...genres, ...extraGenres];
  const mystery = book("mystery-pick", { genre_ids: ["mystery"] });
  const books = [mystery, book("rated-mystery", { status: "Finished", genre_ids: ["mystery"], rating: 4 }),
    ...extraGenres.map(item => book(item.id, { status: "Finished", genre_ids: [item.id], rating: 5 }))];
  assert.deepEqual(getPersonalizedNextReadGroups(books, catalog, [mystery]), [{ genreName: "Mystery", books: [mystery] }]);
});
