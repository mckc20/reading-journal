import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

function migration(name: string) {
  return readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
}

const owner = "00000000-0000-0000-0000-000000000001";
const otherUser = "00000000-0000-0000-0000-000000000002";
const original = "10000000-0000-0000-0000-000000000001";
const destination = "10000000-0000-0000-0000-000000000002";
const otherTarget = "10000000-0000-0000-0000-000000000003";
const parent = "20000000-0000-0000-0000-000000000001";
const reply = "20000000-0000-0000-0000-000000000002";
const attachment = "30000000-0000-0000-0000-000000000001";
const scopes = [
  { scope: "Book", table: "books", target: "book" },
  { scope: "Series", table: "series", target: "series" },
  { scope: "Author", table: "authors", target: "author" },
];

async function login(db: PGlite, userId: string) {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('test.user_id', $1, false)", [userId]);
  await db.exec("SET ROLE authenticated");
}

async function prepareDatabase(db: PGlite) {
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
      SELECT nullif(current_setting('test.user_id', true), '')::uuid
    $$;
    CREATE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW.updated_at := now(); RETURN NEW; END;
    $$;
    INSERT INTO auth.users VALUES ('${owner}'), ('${otherUser}');
  `);

  for (const { table, target } of scopes) {
    await db.exec(`
      CREATE TABLE ${table} (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id));
      INSERT INTO ${table} VALUES ('${original}', '${owner}'), ('${destination}', '${owner}'), ('${otherTarget}', '${otherUser}');
      CREATE TABLE ${target}_notes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        ${target}_id uuid NOT NULL REFERENCES ${table}(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES auth.users(id),
        note_date date NOT NULL DEFAULT CURRENT_DATE,
        label text NOT NULL DEFAULT 'note',
        attribution text,
        content text NOT NULL CHECK (length(btrim(content)) > 0),
        tags text[],
        page_start integer,
        is_favorite boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE ${target}_notes ENABLE ROW LEVEL SECURITY;
      CREATE POLICY owner_only ON ${target}_notes USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
    `);
  }
  await db.exec(migration("20260715_add_journal_tags_visibility"));
  await db.exec(migration("20260716_journal_entry_relationships"));
  await db.exec(migration("20260826_journal_entry_public_ids"));

  const mediaMigration = migration("20260723_journal_media_attachments");
  const storageStart = mediaMigration.indexOf("DROP POLICY IF EXISTS journal_media_select_own");
  const storageEnd = mediaMigration.indexOf("DROP TRIGGER IF EXISTS media_attachments_set_updated_at");
  await db.exec(mediaMigration.slice(mediaMigration.indexOf("CREATE TABLE"), storageStart) + mediaMigration.slice(storageEnd));
  await db.exec(migration("20261130_journal_tag_management"));
  await db.exec(migration("20261201_journal_tag_entries"));
  await db.exec(migration("20261202_standalone_journal"));
  await db.exec("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated");
}

test("standalone entries, replies, media and tags respect ownership", async () => {
  const db = new PGlite();
  try {
    await prepareDatabase(db);
    await login(db, owner);
    await db.query(`
      INSERT INTO standalone_journal (id, user_id, label, content, tags)
      VALUES ($1, $2, 'review', 'A year in reading', ARRAY['reflection'])
    `, [parent, owner]);
    await db.query("INSERT INTO standalone_journal (id, user_id, parent_entry_id, content) VALUES ($1, $2, $3, 'Reply')", [reply, owner, parent]);
    await db.query(`
      INSERT INTO media_attachments (id, user_id, file_path, file_name, file_type, file_size)
      VALUES ($1, $2, 'test.png', 'test.png', 'image/png', 16)
    `, [attachment, owner]);
    await db.query("INSERT INTO journal_entry_media (journal_entry_source, journal_entry_id, media_attachment_id) VALUES ('standalone_note', $1, $2)", [reply, attachment]);
    await db.query(`
      INSERT INTO journal_entry_visibility (user_id, entity_type, entity_id, source, source_id)
      VALUES ($1, 'Standalone', $2::uuid, 'standalone_note', $2::text)
    `, [owner, reply]);
    await db.query("SELECT public.manage_journal_tag_entries('reflection', 'recap')");
    assert.deepEqual((await db.query("SELECT entity_type, label FROM public.list_journal_tag_entries('recap') WHERE included")).rows,
      [{ entity_type: "Standalone", label: "review" }]);

    await login(db, otherUser);
    assert.equal((await db.query("SELECT * FROM standalone_journal")).rows.length, 0);
    assert.equal((await db.query("SELECT * FROM journal_entry_media")).rows.length, 0);
    await assert.rejects(db.query(
      "INSERT INTO standalone_journal (user_id, content) VALUES ($1, 'Wrong owner')", [owner],
    ), /row-level security/);
    await assert.rejects(db.query(
      "INSERT INTO standalone_journal (user_id, parent_entry_id, content) VALUES ($1, $2, 'Wrong parent')", [otherUser, parent],
    ), /standalone_journal_parent_owner_fkey/);

    await login(db, owner);
    await db.query("DELETE FROM standalone_journal WHERE id = $1", [parent]);
    for (const table of ["standalone_journal", "journal_entry_media", "journal_entry_visibility"]) {
      assert.equal((await db.query(`SELECT * FROM ${table}`)).rows.length, 0);
    }
  } finally {
    await db.close();
  }
});

test("same-type reassignment updates whole threads and rolls back failed edits", async () => {
  const db = new PGlite();
  try {
    await prepareDatabase(db);
    await login(db, owner);
    await db.query(`
      INSERT INTO media_attachments (id, user_id, file_path, file_name, file_type, file_size)
      VALUES ($1, $2, 'test.png', 'test.png', 'image/png', 16)
    `, [attachment, owner]);
    const fields = { content: "Edited note", label: "note", entry_date: "2026-11-28", tags: ["edited"] };
    for (const { scope, target } of scopes) {
      const source = `${target}_note`;
      const { rows: [created] } = await db.query(`
        INSERT INTO ${target}_journal (id, user_id, ${target}_id, content, is_favorite)
        VALUES ($1, $2, $3, 'Parent', true) RETURNING public_id
      `, [parent, owner, original]);
      await db.query(`
        INSERT INTO ${target}_journal (id, user_id, ${target}_id, parent_entry_id, content)
        VALUES ($1, $2, $3, $4, 'Reply')
      `, [reply, owner, original, parent]);
      await db.query(`
        INSERT INTO journal_entry_visibility (user_id, entity_type, entity_id, source, source_id)
        VALUES ($1, $2, $3, $4, $5)
      `, [owner, scope, original, source, reply]);
      await db.query(`
        INSERT INTO journal_entry_media (journal_entry_source, journal_entry_id, media_attachment_id, position, caption)
        VALUES ($1, $2, $3, 2, 'Retained caption')
      `, [source, reply, attachment]);

      const move = (id: string, to: string, content = fields.content) => db.query(
        "SELECT public.reassign_journal_thread($1, $2, $3, $4) AS entry", [source, id, to, { ...fields, content }],
      );
      await assert.rejects(move(parent, otherTarget), /Choose an available destination/);
      await assert.rejects(move(reply, destination), /Detach this note/);
      await assert.rejects(move(parent, destination, ""), /check constraint/);
      assert.deepEqual((await db.query(`SELECT DISTINCT ${target}_id AS target FROM ${target}_journal`)).rows, [{ target: original }]);

      const { rows: [updated] } = await move(parent, destination);
      assert.match(JSON.stringify(updated), /Edited note/);
      assert.deepEqual((await db.query(`
        SELECT id, ${target}_id AS target, parent_entry_id, is_favorite FROM ${target}_journal ORDER BY id
      `)).rows, [
        { id: parent, target: destination, parent_entry_id: null, is_favorite: true },
        { id: reply, target: destination, parent_entry_id: parent, is_favorite: false },
      ]);
      assert.deepEqual((await db.query(`SELECT public_id FROM ${target}_journal WHERE id = $1`, [parent])).rows, [created]);
      assert.deepEqual((await db.query("SELECT entity_id, source_id FROM journal_entry_visibility WHERE source = $1", [source])).rows,
        [{ entity_id: destination, source_id: reply }]);
      assert.deepEqual((await db.query("SELECT position, caption FROM journal_entry_media WHERE journal_entry_source = $1", [source])).rows,
        [{ position: 2, caption: "Retained caption" }]);
      await login(db, otherUser);
      await assert.rejects(move(parent, otherTarget), /Journal entry is unavailable/);
      await login(db, owner);
    }
  } finally {
    await db.close();
  }
});
