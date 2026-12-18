import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = (name: string) => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
const owner = "00000000-0000-0000-0000-000000000001";
const reader = "00000000-0000-0000-0000-000000000002";
const book = "10000000-0000-0000-0000-000000000001";
const foreignBook = "10000000-0000-0000-0000-000000000002";
const wishlistBook = "10000000-0000-0000-0000-000000000003";
const author = "20000000-0000-0000-0000-000000000001";
const series = "30000000-0000-0000-0000-000000000001";
const genre = "40000000-0000-0000-0000-000000000001";

test("Favorite Stats publish only valid selections and respect the owner's sharing preference", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE authenticated;
      CREATE ROLE anon;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
        SELECT nullif(current_setting('test.user_id', true), '')::uuid
      $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE TABLE profiles (id uuid PRIMARY KEY);
      CREATE TABLE books (id uuid PRIMARY KEY, user_id uuid NOT NULL, status text NOT NULL, title text, cover_url text, series_id uuid, volume_number numeric);
      CREATE TABLE book_authors (book_id uuid, author_id uuid, position integer);
      CREATE TABLE authors (id uuid PRIMARY KEY, user_id uuid NOT NULL, name text, photo_url text);
      CREATE TABLE series (id uuid PRIMARY KEY, user_id uuid NOT NULL, is_wishlist_only boolean NOT NULL, name text, cover_url text);
      CREATE TABLE genres (id uuid PRIMARY KEY, user_id uuid, is_system boolean NOT NULL, name text);
      CREATE TABLE user_settings (user_id uuid PRIMARY KEY, privacy jsonb);
      ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
      CREATE POLICY profile_owner ON profiles TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
      GRANT SELECT, INSERT, UPDATE ON profiles TO authenticated;
      INSERT INTO books VALUES ('${book}', '${owner}', 'Finished', 'Favorite book', 'book-cover', '${series}', 1),
        ('${foreignBook}', '${reader}', 'Reading', 'Someone else’s book', 'private-cover', '${series}', 2),
        ('${wishlistBook}', '${owner}', 'Wishlist', 'Wishlist book', 'wishlist-cover', '${series}', 3);
      INSERT INTO authors VALUES ('${author}', '${owner}', 'Favorite author', 'author-photo');
      INSERT INTO series VALUES ('${series}', '${owner}', false, 'Favorite series', 'series-cover');
      INSERT INTO book_authors VALUES ('${book}', '${author}', 0);
      INSERT INTO genres VALUES ('${genre}', NULL, true, 'Fantasy');
    `);
    await db.exec(migration("20261212_profile_favorite_stats"));
    await db.exec(migration("20261213_profile_favorite_artwork"));
    await db.exec(migration("20261214_custom_profile_favorites"));

    await db.exec(`SET ROLE authenticated; SET test.user_id = '${owner}';`);
    await db.query("INSERT INTO profiles (id, favorite_author_id, favorite_series_id, favorite_genre_id, favorite_book_id) VALUES ($1, $2, $3, $4, $5)",
      [owner, author, series, genre, book]);
    for (const id of [foreignBook, wishlistBook]) {
      await assert.rejects(db.query("UPDATE profiles SET favorite_book_id = $1 WHERE id = $2", [id, owner]), /Choose a favorite book/);
    }

    await db.exec(`SET test.user_id = '${reader}';`);
    assert.deepEqual((await db.query("SELECT * FROM profiles WHERE id = $1", [owner])).rows, []);
    const publicStats = () => db.query("SELECT * FROM get_public_favorite_stats($1)", [owner]);
    assert.deepEqual((await publicStats()).rows, [{ author: "Favorite author", series: "Favorite series", genre: "Fantasy", book: "Favorite book", author_photo_url: "author-photo", series_cover_url: "series-cover", book_cover_url: "book-cover", book_authors: ["Favorite author"], series_authors: ["Favorite author"], series_book_cover_urls: ["book-cover"] }]);

    await db.exec(`SET test.user_id = '${owner}';`);
    await db.query("UPDATE profiles SET favorite_book_id = NULL, favorite_book_name = $1 WHERE id = $2", ["A book outside the library", owner]);
    await db.exec(`SET test.user_id = '${reader}';`);
    const customBook = (await publicStats()).rows[0];
    assert.equal(customBook.book, "A book outside the library");
    assert.equal(customBook.book_cover_url, null);
    assert.deepEqual(customBook.book_authors, []);
    await db.exec(`SET test.user_id = '${owner}';`);
    await db.query("UPDATE profiles SET favorite_book_id = $1, favorite_book_name = NULL WHERE id = $2", [book, owner]);
    await db.exec(`SET test.user_id = '${reader}';`);

    await db.exec(`RESET ROLE; INSERT INTO user_settings VALUES ('${owner}', '{"share_favorite_stats":false}'); SET ROLE authenticated;`);
    assert.deepEqual((await publicStats()).rows, []);

    await db.exec(`RESET ROLE; DELETE FROM books WHERE id = '${book}'; DELETE FROM user_settings; SET ROLE authenticated;`);
    const afterDelete = (await publicStats()).rows[0];
    assert.equal(afterDelete.book, null);
    assert.equal(afterDelete.book_cover_url, null);

    await db.exec("SET ROLE anon; RESET test.user_id;");
    await assert.rejects(publicStats(), /permission denied/);
  } finally {
    await db.close();
  }
});
