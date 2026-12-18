import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = (name: string) => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
const owner = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
const book = "10000000-0000-0000-0000-000000000001";
const wish = "10000000-0000-0000-0000-000000000002";
const finished = "10000000-0000-0000-0000-000000000003";
const otherBook = "10000000-0000-0000-0000-000000000004";
const secondVolume = "10000000-0000-0000-0000-000000000005";
const separateVolume = "10000000-0000-0000-0000-000000000006";
const ownerSeries = "20000000-0000-0000-0000-000000000001";
const separateSeries = "20000000-0000-0000-0000-000000000002";
const otherSeries = "20000000-0000-0000-0000-000000000003";

async function setup(db: PGlite) {
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
      SELECT nullif(current_setting('test.user_id', true), '')::uuid
    $$;
    CREATE TABLE public.books (
      id uuid PRIMARY KEY, user_id uuid NOT NULL, status text NOT NULL, date_started date, current_page integer, total_pages integer
    );
    ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
    CREATE POLICY books_owner ON public.books TO authenticated USING (user_id = auth.uid());
    GRANT SELECT, UPDATE, DELETE ON public.books TO authenticated;
    INSERT INTO auth.users VALUES ('${owner}'), ('${other}');
    INSERT INTO public.books (id, user_id, status) VALUES ('${book}', '${owner}', 'DNF'), ('${wish}', '${owner}', 'Wishlist'),
      ('${finished}', '${owner}', 'Finished'), ('${otherBook}', '${other}', 'Reading');
  `);
  await db.exec(migration("20261203_reading_goals_and_book_plans"));
}

async function setupSeries(db: PGlite) {
  await db.exec(`
    CREATE TABLE public.series (id uuid PRIMARY KEY, user_id uuid NOT NULL);
    ALTER TABLE public.series ENABLE ROW LEVEL SECURITY;
    CREATE POLICY series_owner ON public.series TO authenticated USING (user_id = auth.uid());
    GRANT SELECT, UPDATE, DELETE ON public.series TO authenticated;
    ALTER TABLE public.books ADD COLUMN series_id uuid REFERENCES public.series ON DELETE SET NULL;
    ALTER TABLE public.books ADD COLUMN volume_number numeric;
    INSERT INTO public.series VALUES ('${ownerSeries}', '${owner}'), ('${separateSeries}', '${owner}'),
      ('${otherSeries}', '${other}');
    UPDATE public.books SET series_id = '${ownerSeries}' WHERE id IN ('${book}', '${wish}', '${finished}', '${otherBook}');
    INSERT INTO public.books (id, user_id, status, series_id, volume_number)
      VALUES ('${secondVolume}', '${owner}', 'Reading', '${ownerSeries}', 3),
      ('${separateVolume}', '${owner}', 'To Read', '${separateSeries}', 1);
  `);
}

test("goals and single-book plans validate private writes and follow book deletion", async () => {
  const db = new PGlite();
  try {
    await setup(db);
    await db.exec(`SET ROLE authenticated; SET test.user_id = '${owner}';`);
    const goal = (period: string, start: string, end: string, minimum = 1, stretch: number | null = null) =>
      db.query<{ id: string }>(`INSERT INTO public.reading_goals
        (period, start_date, end_date, minimum_books, stretch_books) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [period, start, end, minimum, stretch]);
    const [{ id: goalId }] = (await goal("custom", "2024-02-01", "2024-02-29", 15, 20)).rows;
    await goal("month", "2024-02-01", "2024-02-29");
    await goal("year", "2024-01-01", "2024-12-31");
    for (const fields of [
      ["custom", "2024-02-01", "2024-02-28"], ["month", "2024-02-02", "2024-02-29"],
      ["month", "2024-02-01", "2024-02-28"], ["year", "2024-02-01", "2025-01-31"],
      ["year", "2024-01-01", "2024-12-31", 0], ["year", "2024-01-01", "2024-12-31", 20, 15],
    ] as const) await assert.rejects(goal(...fields), /check constraint/);
    await db.query("UPDATE public.reading_goals SET minimum_books = 16 WHERE id = $1", [goalId]);
    await assert.rejects(db.query("UPDATE public.reading_goals SET user_id = $1 WHERE id = $2", [other, goalId]), /permission denied/);

    const insertPlan = (id: string, daysFromToday = 0, zone = "Europe/Vienna") => db.query<{ id: string; start_date: string; expected: string }>(
      `INSERT INTO public.reading_plans (book_id, deadline, reader_zone)
       VALUES ($1, (statement_timestamp() AT TIME ZONE $3)::date + $2::integer, $3)
       RETURNING id, start_date::text, (statement_timestamp() AT TIME ZONE $3)::date::text AS expected`,
      [id, daysFromToday, zone],
    );
    const [plan] = (await insertPlan(book)).rows;
    assert.equal(plan.start_date, plan.expected);
    for (const id of [wish, finished, otherBook]) {
      await assert.rejects(insertPlan(id), /unfinished book from your library/);
    }
    await assert.rejects(insertPlan(book, -1), /today or later/);
    await assert.rejects(db.query("UPDATE public.reading_plans SET deadline = 'infinity' WHERE id = $1", [plan.id]), /today or later/);
    await assert.rejects(db.query("UPDATE public.reading_plans SET reader_zone = 'Invalid/Zone' WHERE id = $1", [plan.id]), /valid time zone/);
    await assert.rejects(db.query("UPDATE public.reading_plans SET book_id = $1 WHERE id = $2", [otherBook, plan.id]), /permission denied/);
    await db.query("UPDATE public.reading_plans SET deadline = start_date + 3 WHERE id = $1", [plan.id]);

    await db.exec(`SET test.user_id = '${other}';`);
    const [otherPlan] = (await insertPlan(otherBook, 1)).rows;
    assert.deepEqual((await db.query("SELECT id FROM public.reading_plans")).rows, [{ id: otherPlan.id }]);
    assert.equal((await db.query("SELECT id FROM public.reading_goals")).rows.length, 0);
    for (const [table, id] of [["reading_goals", goalId], ["reading_plans", plan.id]]) {
      assert.equal((await db.query(`DELETE FROM public.${table} WHERE id = $1 RETURNING id`, [id])).rows.length, 0);
    }
    assert.equal((await db.query("UPDATE public.reading_goals SET minimum_books = 19 WHERE id = $1 RETURNING id", [goalId])).rows.length, 0);
    assert.equal((await db.query("UPDATE public.reading_plans SET deadline = start_date + 2 WHERE id = $1 RETURNING id", [plan.id])).rows.length, 0);
    await assert.rejects(insertPlan(book), /unfinished book from your library/);
    await db.exec("SET ROLE anon; RESET test.user_id;");
    await assert.rejects(db.query("SELECT * FROM public.reading_goals"), /permission denied/);
    await assert.rejects(db.query("SELECT * FROM public.reading_plans"), /permission denied/);

    await db.exec(`SET ROLE authenticated; SET test.user_id = '${owner}';`);
    await db.query("UPDATE public.books SET status = 'To Read' WHERE id = $1", [wish]);
    const [acquiredPlan] = (await insertPlan(wish)).rows;
    assert.equal((await db.query("DELETE FROM public.reading_plans WHERE id = $1 RETURNING id", [acquiredPlan.id])).rows.length, 1);
    assert.equal((await db.query("DELETE FROM public.reading_goals WHERE id = $1 RETURNING id", [goalId])).rows.length, 1);
    await db.query("DELETE FROM public.books WHERE id = $1", [book]);
    assert.equal((await db.query("SELECT id FROM public.reading_plans")).rows.length, 0);
  } finally {
    await db.close();
  }
});

test("the series migration preserves book plans and creates immutable private selections atomically", async () => {
  const db = new PGlite();
  try {
    await setup(db);
    await setupSeries(db);
    await db.exec(`SET ROLE authenticated; SET test.user_id = '${owner}';`);
    const [{ id: oldPlan }] = (await db.query<{ id: string }>(`INSERT INTO public.reading_plans
      (book_id, deadline, reader_zone) VALUES ($1, (statement_timestamp() AT TIME ZONE 'UTC')::date + 1, 'UTC') RETURNING id`, [book])).rows;
    await db.exec("RESET ROLE;");
    await db.exec(migration("20261204_series_reading_plans"));
    await db.exec("SET ROLE authenticated;");
    assert.deepEqual((await db.query("SELECT book_id, series_id, volume_ids FROM public.reading_plans WHERE id = $1", [oldPlan])).rows,
      [{ book_id: book, series_id: null, volume_ids: null }]);

    const createSeriesPlan = (series: string, volumes: (string | null)[], bookId: string | null = null) =>
      db.query<{ id: string }>(`INSERT INTO public.reading_plans (series_id, volume_ids, book_id, deadline, reader_zone)
        VALUES ($1, $2::uuid[], $3, (statement_timestamp() AT TIME ZONE 'UTC')::date + 1, 'UTC') RETURNING id`,
      [series, volumes, bookId]);
    const [{ id }] = (await createSeriesPlan(ownerSeries, [book, secondVolume])).rows;
    for (const selection of [[], [book, null], [book, book], [book, wish], [book, finished], [book, separateVolume], [book, otherBook]]) {
      await assert.rejects(createSeriesPlan(ownerSeries, selection), /distinct unfinished volumes/);
    }
    await assert.rejects(createSeriesPlan(otherSeries, [book]), /series from your library/);
    await assert.rejects(createSeriesPlan(ownerSeries, [book, secondVolume], book), /selection_valid/);
    assert.equal((await db.query("SELECT id FROM public.reading_plans")).rows.length, 2);
    await assert.rejects(db.query("UPDATE public.reading_plans SET volume_ids = $1::uuid[] WHERE id = $2", [[book], id]), /permission denied/);
    await assert.rejects(db.query("UPDATE public.reading_plans SET series_id = $1 WHERE id = $2", [separateSeries, id]), /permission denied/);
    await db.query("UPDATE public.reading_plans SET deadline = start_date + 3 WHERE id = $1", [id]);

    await db.exec(`SET test.user_id = '${other}';`);
    assert.equal((await db.query("SELECT id FROM public.reading_plans")).rows.length, 0);
    assert.equal((await db.query("UPDATE public.reading_plans SET deadline = start_date + 4 WHERE id = $1 RETURNING id", [id])).rows.length, 0);
    assert.equal((await db.query("DELETE FROM public.reading_plans WHERE id = $1 RETURNING id", [id])).rows.length, 0);
    await assert.rejects(createSeriesPlan(ownerSeries, [otherBook]), /series from your library/);
    await db.exec("SET ROLE anon; RESET test.user_id;");
    await assert.rejects(db.query("SELECT * FROM public.reading_plans"), /permission denied/);

    await db.exec(`SET ROLE authenticated; SET test.user_id = '${owner}';`);
    await db.query("UPDATE public.books SET volume_number = 5, series_id = $1 WHERE id = $2", [separateSeries, secondVolume]);
    await db.query("DELETE FROM public.books WHERE id = $1", [book]);
    assert.deepEqual((await db.query("SELECT id, volume_ids FROM public.reading_plans")).rows, [{ id, volume_ids: [book, secondVolume] }]);
    await db.query("DELETE FROM public.series WHERE id = $1", [ownerSeries]);
    assert.equal((await db.query("SELECT id FROM public.reading_plans")).rows.length, 0);
  } finally {
    await db.close();
  }
});

test("start plans keep existing deadlines and restrict new selections and date edits", async () => {
  const db = new PGlite();
  try {
    await setup(db);
    await setupSeries(db);
    await db.exec(migration("20261204_series_reading_plans"));
    await db.exec(`SET ROLE authenticated; SET test.user_id = '${owner}';`);
    const utcDay = "(statement_timestamp() AT TIME ZONE 'UTC')::date";
    const [{ id: finishPlan }] = (await db.query<{ id: string }>(`INSERT INTO public.reading_plans
      (book_id, deadline, reader_zone) VALUES ($1, ${utcDay} + 1, 'UTC') RETURNING id`, [book])).rows;
    await db.exec("RESET ROLE;");
    await db.exec(migration("20261205_reading_start_plans"));
    await db.exec(`UPDATE public.books SET status = 'To Read' WHERE id = '${otherBook}'; SET ROLE authenticated;`);
    const startPlan = (id: string, days = 1) => db.query<{ id: string }>(`INSERT INTO public.reading_plans
      (book_id, target_start_date, reader_zone) VALUES ($1, ${utcDay} + $2::integer, 'UTC') RETURNING id`, [id, days]);
    const seriesPlan = (ids: string[]) => db.query<{ id: string }>(`INSERT INTO public.reading_plans
      (series_id, volume_ids, target_start_date, reader_zone)
      VALUES ($1, $2::uuid[], ${utcDay}, 'UTC') RETURNING id`, [ownerSeries, ids]);

    assert.deepEqual((await db.query("SELECT target_start_date FROM public.reading_plans WHERE id = $1", [finishPlan])).rows,
      [{ target_start_date: null }]);
    for (const id of [book, wish, secondVolume, finished, otherBook]) {
      await assert.rejects(startPlan(id), /haven’t started yet/);
    }
    await assert.rejects(startPlan(separateVolume, -1), /today or later/);
    await assert.rejects(seriesPlan([book, secondVolume]), /haven’t started yet/);
    const [{ id }] = (await startPlan(separateVolume, 0)).rows;
    await db.query("UPDATE public.books SET status = 'Up Next' WHERE id IN ($1, $2)", [book, secondVolume]);
    await seriesPlan([book, secondVolume]);
    await assert.rejects(seriesPlan([book, otherBook]), /haven’t started yet/);
    await assert.rejects(seriesPlan([book, book]), /haven’t started yet/);
    await assert.rejects(seriesPlan([book, separateVolume]), /haven’t started yet/);
    await db.query(`UPDATE public.books SET date_started = ${utcDay}, current_page = 1 WHERE id = $1`, [book]);
    await assert.rejects(startPlan(book), /haven’t started yet/);
    assert.equal((await db.query("SELECT id FROM public.reading_plans")).rows.length, 3);

    await db.query(`UPDATE public.reading_plans SET target_start_date = ${utcDay} + 3 WHERE id = $1`, [id]);
    await assert.rejects(db.query(`UPDATE public.reading_plans SET target_start_date = ${utcDay} - 1 WHERE id = $1`, [id]), /today or later/);
    await assert.rejects(db.query(`UPDATE public.reading_plans SET deadline = ${utcDay}, target_start_date = NULL WHERE id = $1`, [id]), /original type/);
    await assert.rejects(db.query(`UPDATE public.reading_plans SET deadline = ${utcDay} WHERE id = $1`, [id]), /original type/);
    await assert.rejects(db.query(`UPDATE public.reading_plans SET target_start_date = ${utcDay} WHERE id = $1`, [finishPlan]), /dates_valid/);
    await db.exec(`SET test.user_id = '${other}';`);
    assert.equal((await db.query("SELECT id FROM public.reading_plans")).rows.length, 0);
    assert.equal((await db.query(`UPDATE public.reading_plans SET target_start_date = ${utcDay} + 5 WHERE id = $1 RETURNING id`, [id])).rows.length, 0);
    await db.exec(`SET test.user_id = '${owner}';`);
    assert.equal((await db.query("DELETE FROM public.reading_plans WHERE id = $1 RETURNING id", [id])).rows.length, 1);
  } finally {
    await db.close();
  }
});

test("plan edits can change dates and series volumes while keeping the original subject and type", async () => {
  const db = new PGlite();
  try {
    await setup(db);
    await setupSeries(db);
    await db.exec(migration("20261204_series_reading_plans"));
    await db.exec(migration("20261205_reading_start_plans"));
    await db.exec(migration("20261206_edit_reading_plan_selection"));
    const utcDay = "(statement_timestamp() AT TIME ZONE 'UTC')::date";
    await db.exec(`SET ROLE authenticated; SET test.user_id = '${owner}';`);
    const [{ id: single }] = (await db.query<{ id: string }>(`INSERT INTO public.reading_plans
      (book_id, deadline, reader_zone) VALUES ($1, ${utcDay} + 1, 'UTC') RETURNING id`, [book])).rows;
    const [{ id: series }] = (await db.query<{ id: string }>(`INSERT INTO public.reading_plans
      (series_id, volume_ids, deadline, reader_zone) VALUES ($1, ARRAY[$2::uuid], ${utcDay} + 1, 'UTC') RETURNING id`, [ownerSeries, secondVolume])).rows;

    await assert.rejects(db.query("UPDATE public.reading_plans SET book_id = $2 WHERE id = $1", [single, secondVolume]), /permission denied/);
    await assert.rejects(db.query("UPDATE public.reading_plans SET series_id = $2 WHERE id = $1", [series, separateSeries]), /permission denied/);
    await assert.rejects(db.query(`UPDATE public.reading_plans SET start_date = ${utcDay} WHERE id = $1`, [single]), /permission denied/);
    await assert.rejects(db.query(`UPDATE public.reading_plans SET deadline = NULL, target_start_date = ${utcDay} WHERE id = $1`, [series]), /original type/);

    const changeVolumes = (ids: string[]) => db.query("UPDATE public.reading_plans SET volume_ids = $2::uuid[] WHERE id = $1 RETURNING volume_ids", [series, ids]);
    for (const id of [wish, finished, separateVolume, otherBook]) {
      await assert.rejects(changeVolumes([secondVolume, id]), /unfinished volumes from this series/);
    }
    await assert.rejects(changeVolumes([secondVolume, secondVolume]), /distinct volumes/);
    await assert.rejects(changeVolumes([]), /distinct volumes/);
    await db.query("UPDATE public.books SET status = 'Finished' WHERE id = $1", [secondVolume]);
    await db.query(`UPDATE public.reading_plans SET deadline = ${utcDay} + 2 WHERE id = $1`, [series]);
    assert.deepEqual((await changeVolumes([secondVolume, book])).rows, [{ volume_ids: [secondVolume, book] }]);

    // Simulate an existing plan whose deadline has already passed.
    await db.exec(`RESET ROLE;
      ALTER TABLE public.reading_plans DISABLE TRIGGER reading_plans_validate_dates;
      UPDATE public.reading_plans SET start_date = ${utcDay} - 2, deadline = ${utcDay} - 1 WHERE id = '${series}';
      ALTER TABLE public.reading_plans ENABLE TRIGGER reading_plans_validate_dates;
      SET ROLE authenticated;`);
    await db.query("DELETE FROM public.books WHERE id = $1", [book]);
    assert.deepEqual((await changeVolumes([secondVolume])).rows, [{ volume_ids: [secondVolume] }]);
    await assert.rejects(db.query(`UPDATE public.reading_plans SET deadline = ${utcDay} - 2 WHERE id = $1`, [series]), /today or later/);

    const [{ id: start }] = (await db.query<{ id: string }>(`INSERT INTO public.reading_plans
      (series_id, volume_ids, target_start_date, reader_zone)
      VALUES ($1, ARRAY[$2::uuid], ${utcDay} + 1, 'UTC') RETURNING id`, [separateSeries, separateVolume])).rows;
    await db.query("UPDATE public.books SET series_id = $2, status = 'Reading' WHERE id = $1", [secondVolume, separateSeries]);
    await assert.rejects(db.query("UPDATE public.reading_plans SET volume_ids = $2::uuid[] WHERE id = $1",
      [start, [separateVolume, secondVolume]]), /haven’t started yet/);
    await db.exec(`SET test.user_id = '${other}';`);
    assert.deepEqual((await changeVolumes([otherBook])).rows, []);
  } finally {
    await db.close();
  }
});

test("point plan targets preserve older plans and validate private single-book writes", async () => {
  const db = new PGlite();
  try {
    await setup(db);
    await setupSeries(db);
    await db.exec(migration("20261204_series_reading_plans"));
    await db.exec(migration("20261205_reading_start_plans"));
    await db.exec(migration("20261206_edit_reading_plan_selection"));
    const utcDay = "(statement_timestamp() AT TIME ZONE 'UTC')::date";
    await db.exec(`UPDATE public.books SET total_pages = 301, current_page = 150 WHERE id IN ('${book}', '${otherBook}');
      SET ROLE authenticated; SET test.user_id = '${owner}';`);
    const [{ id: existing }] = (await db.query<{ id: string }>(`INSERT INTO public.reading_plans
      (book_id, deadline, reader_zone) VALUES ($1, ${utcDay} + 1, 'UTC') RETURNING id`, [book])).rows;
    await db.exec("RESET ROLE");
    await db.exec(migration("20261211_reading_plan_targets"));
    await db.exec("SET ROLE authenticated");
    const selectTarget = (id: string) => db.query("SELECT target_unit, target_value FROM public.reading_plans WHERE id = $1", [id]);
    assert.deepEqual((await selectTarget(existing)).rows, [{ target_unit: null, target_value: null }]);

    const insert = (id: string, unit: string | null, value: number | string | null, days = 1) =>
      db.query<{ id: string }>(`INSERT INTO public.reading_plans (book_id, deadline, reader_zone, target_unit, target_value)
        VALUES ($1, ${utcDay} + $4::integer, 'UTC', $2, $3) RETURNING id`, [id, unit, value, days]);
    const [{ id }] = (await insert(book, "percentage", 50)).rows;
    await assert.rejects(insert(book, "page", 150), /ahead of your current page/);
    await assert.rejects(insert(book, "percentage", 49), /ahead of your current page/);
    await assert.rejects(insert(book, "page", 302), /within the book’s total pages/);
    await assert.rejects(insert(secondVolume, "page", 1), /Add a total page count/);
    await assert.rejects(insert(otherBook, "page", 200), /your library/);
    await assert.rejects(insert(book, "page", 200, -1), /today or later/);
    await assert.rejects(insert(book, "page", "150.5"), /invalid input syntax for type integer/);
    for (const [unit, value] of [[null, 151], ["page", null], ["page", 0], ["percentage", 101], ["chapter", 1]] as const) {
      await assert.rejects(insert(book, unit, value), /reading_plans_target_valid/);
    }
    await assert.rejects(db.query(`INSERT INTO public.reading_plans
      (book_id, target_start_date, reader_zone, target_unit, target_value)
      VALUES ($1, ${utcDay}, 'UTC', 'page', 1)`, [separateVolume]), /reading_plans_target_valid/);
    await assert.rejects(db.query(`INSERT INTO public.reading_plans
      (series_id, volume_ids, deadline, reader_zone, target_unit, target_value)
      VALUES ($1, ARRAY[$2::uuid], ${utcDay}, 'UTC', 'page', 1)`, [ownerSeries, secondVolume]), /reading_plans_target_valid/);
    await assert.rejects(db.query("UPDATE public.reading_plans SET target_unit = 'page', target_value = 200 WHERE id = $1", [existing]), /original type/);
    await assert.rejects(db.query("UPDATE public.reading_plans SET target_unit = NULL, target_value = NULL WHERE id = $1", [id]), /original type/);
    await assert.rejects(db.query("UPDATE public.reading_plans SET book_id = $2 WHERE id = $1", [id, secondVolume]), /permission denied/);
    await db.query("UPDATE public.reading_plans SET target_unit = 'page', target_value = 200 WHERE id = $1", [id]);
    await db.query("UPDATE public.books SET total_pages = NULL WHERE id = $1", [book]);
    await db.query(`UPDATE public.reading_plans SET deadline = ${utcDay} + 2, target_value = 200 WHERE id = $1`, [id]);
    assert.deepEqual((await selectTarget(id)).rows, [{ target_unit: "page", target_value: 200 }]);
    await assert.rejects(db.query("UPDATE public.reading_plans SET target_value = 201 WHERE id = $1", [id]), /Add a total page count/);

    await db.exec(`SET test.user_id = '${other}';`);
    assert.deepEqual((await selectTarget(id)).rows, []);
    assert.deepEqual((await db.query("UPDATE public.reading_plans SET target_value = 201 WHERE id = $1 RETURNING id", [id])).rows, []);
    assert.deepEqual((await db.query("DELETE FROM public.reading_plans WHERE id = $1 RETURNING id", [id])).rows, []);
    await db.exec("RESET ROLE; SET ROLE anon;");
    await assert.rejects(selectTarget(id), /permission denied/);
    await assert.rejects(insert(book, "page", 200), /permission denied/);

    await db.exec(`RESET ROLE; SET ROLE authenticated; SET test.user_id = '${owner}';`);
    assert.equal((await db.query("DELETE FROM public.reading_plans WHERE id = $1 RETURNING id", [id])).rows.length, 1);
    await db.query("UPDATE public.books SET total_pages = 301 WHERE id = $1", [book]);
    const [{ id: cascading }] = (await insert(book, "page", 200)).rows;
    await db.query("DELETE FROM public.books WHERE id = $1", [book]);
    assert.deepEqual((await selectTarget(cascading)).rows, []);
  } finally {
    await db.close();
  }
});
