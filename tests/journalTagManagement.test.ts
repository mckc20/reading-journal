import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(new URL("../supabase/migrations/20261130_journal_tag_management.sql", import.meta.url), "utf8");
const entryMigration = readFileSync(new URL("../supabase/migrations/20261201_journal_tag_entries.sql", import.meta.url), "utf8");
const owner = "00000000-0000-0000-0000-000000000001";
const anotherUser = "00000000-0000-0000-0000-000000000002";
const book = "10000000-0000-0000-0000-000000000001";
const author = "20000000-0000-0000-0000-000000000001";
const series = "30000000-0000-0000-0000-000000000001";
const firstEntry = "00000000-1111-0000-0000-000000000001";
const secondEntry = "00000000-1111-0000-0000-000000000002";
const otherEntry = "00000000-1111-0000-0000-000000000003";

test("manages journal tags across sources while preserving unrelated tags and other users' entries", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE authenticated;
      CREATE ROLE anon;
      CREATE SCHEMA auth;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
        SELECT nullif(current_setting('test.user_id', true), '')::uuid
      $$;
    `);
    for (const entity of ["book", "author", "series"]) {
      await db.exec(`
        CREATE TABLE ${entity}_journal (
          id uuid PRIMARY KEY, ${entity}_id uuid, user_id uuid, tags text[],
          content text DEFAULT 'Journal text', label text DEFAULT 'note', entry_date date DEFAULT CURRENT_DATE
        );
        ALTER TABLE ${entity}_journal ENABLE ROW LEVEL SECURITY;
        CREATE POLICY owner_only ON ${entity}_journal USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
        GRANT SELECT, UPDATE ON ${entity}_journal TO authenticated;
      `);
    }
    await db.exec(`
      INSERT INTO book_journal (id, book_id, user_id, tags) VALUES
        ('${firstEntry}', '${book}', '${owner}', ARRAY['Forest', 'notes', '__journal:reading-log:1']),
        ('${secondEntry}', '${book}', '${owner}', ARRAY['next']),
        ('${otherEntry}', '${book}', '${anotherUser}', ARRAY['forest']);
      INSERT INTO author_journal (id, author_id, user_id, tags)
        VALUES ('${firstEntry}', '${author}', '${owner}', ARRAY[' forest ', 'favorite']);
      INSERT INTO series_journal (id, series_id, user_id, tags) VALUES
        ('${firstEntry}', '${series}', '${owner}', ARRAY['fun', '#review']),
        ('${secondEntry}', '${series}', '${owner}', NULL);
      ${migration}
      ${entryMigration}
      SET ROLE anon;
    `);
    await assert.rejects(db.query("SELECT public.manage_journal_tag('forest', NULL)"), /permission denied/);
    await assert.rejects(db.query("SELECT * FROM public.list_journal_tag_entries('forest')"), /permission denied/);
    await db.exec(`RESET ROLE; SELECT set_config('test.user_id', '${owner}', false); SET ROLE authenticated;`);

    const list = await db.query("SELECT * FROM public.list_journal_tag_members('FOREST') ORDER BY entity_type");
    assert.deepEqual(list.rows, [
      { entity_type: "Author", entity_id: author, included: true },
      { entity_type: "Book", entity_id: book, included: true },
      { entity_type: "Series", entity_id: series, included: false },
    ]);

    const entries = await db.query(`
      SELECT entity_type, entry_id, included, label FROM public.list_journal_tag_entries('FOREST')
      ORDER BY entity_type, entry_id
    `);
    assert.deepEqual(entries.rows, [
      { entity_type: "Author", entry_id: firstEntry, included: true, label: "note" },
      { entity_type: "Book", entry_id: firstEntry, included: true, label: "note" },
      { entity_type: "Book", entry_id: secondEntry, included: false, label: "note" },
      { entity_type: "Series", entry_id: firstEntry, included: false, label: "review" },
      { entity_type: "Series", entry_id: secondEntry, included: false, label: "note" },
    ]);

    await assert.rejects(db.query("SELECT public.manage_journal_tag_entries('forest', 'notes')"), /already exists/);
    await assert.rejects(db.query("SELECT public.manage_journal_tag_entries('forest', '__journal:reserved')"), /valid tag name/);
    await assert.rejects(db.query("SELECT public.manage_journal_tag_entries($1, $2, $3)", [
      "forest", "Woods", JSON.stringify([{ entity_type: "Series", entry_id: "invalid" }]),
    ]), /invalid input syntax/);
    const tags = async (entity: string) => (await db.query(`SELECT tags FROM ${entity}_journal ORDER BY id`)).rows;
    assert.deepEqual(await tags("author"), [{ tags: [" forest ", "favorite"] }]);

    await db.query("SELECT public.manage_journal_tag_entries($1, $2, $3, $4)", [
      "forest", "Woods",
      JSON.stringify([{ entity_type: "Series", entry_id: secondEntry }, { entity_type: "Book", entry_id: otherEntry }]),
      JSON.stringify([{ entity_type: "Author", entry_id: firstEntry }]),
    ]);

    assert.deepEqual(await tags("book"), [
      { tags: ["notes", "__journal:reading-log:1", "Woods"] }, { tags: ["next"] },
    ]);
    assert.deepEqual(await tags("author"), [{ tags: ["favorite"] }]);
    assert.deepEqual(await tags("series"), [{ tags: ["fun", "#review"] }, { tags: ["Woods"] }]);

    await db.query("SELECT public.manage_journal_tag_entries('woods', NULL)");
    assert.deepEqual(await tags("series"), [{ tags: ["fun", "#review"] }, { tags: null }]);
    assert.deepEqual(await tags("book"), [{ tags: ["notes", "__journal:reading-log:1"] }, { tags: ["next"] }]);
    await db.exec("RESET ROLE");
    assert.deepEqual((await db.query("SELECT tags FROM book_journal WHERE id = $1", [otherEntry])).rows, [{ tags: ["forest"] }]);
  } finally {
    await db.close();
  }
});
