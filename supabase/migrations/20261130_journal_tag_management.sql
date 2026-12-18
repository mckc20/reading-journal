CREATE OR REPLACE FUNCTION public.journal_tag_key(p_tag text)
RETURNS text
LANGUAGE sql IMMUTABLE STRICT
SET search_path = ''
AS $$
  SELECT CASE lower(btrim(p_tag)) WHEN '#review' THEN 'review' ELSE lower(btrim(p_tag)) END
$$;

CREATE OR REPLACE FUNCTION public.list_journal_tag_members(p_tag text)
RETURNS TABLE (entity_type text, entity_id uuid, included boolean)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT entries.entity_type, entries.entity_id,
    bool_or(EXISTS (
      SELECT 1 FROM unnest(entries.tags) AS tag(value)
      WHERE public.journal_tag_key(tag.value) = public.journal_tag_key(p_tag)
    )) AS included
  FROM (
    SELECT 'Book' AS entity_type, book_id AS entity_id, tags
    FROM public.book_journal WHERE user_id = auth.uid()
    UNION ALL
    SELECT 'Author', author_id, tags FROM public.author_journal WHERE user_id = auth.uid()
    UNION ALL
    SELECT 'Series', series_id, tags FROM public.series_journal WHERE user_id = auth.uid()
  ) AS entries
  GROUP BY entries.entity_type, entries.entity_id
$$;

CREATE OR REPLACE FUNCTION public.manage_journal_tag(
  p_tag text,
  p_name text,
  p_added jsonb DEFAULT '[]'::jsonb,
  p_removed jsonb DEFAULT '[]'::jsonb
)
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  owner_id uuid := auth.uid();
  old_key text := public.journal_tag_key(p_tag);
  new_name text := btrim(p_name);
  new_key text := public.journal_tag_key(new_name);
  source record;
  added_ids uuid[];
  removed_ids uuid[];
BEGIN
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'Sign in to manage journal tags.' USING ERRCODE = '42501';
  END IF;
  IF old_key IS NULL OR old_key = '' OR starts_with(old_key, '__journal:') THEN
    RAISE EXCEPTION 'This tag cannot be changed.';
  END IF;
  IF new_key = '' OR starts_with(new_key, '__journal:') THEN
    RAISE EXCEPTION 'Enter a valid tag name.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('journal-tags:' || owner_id::text, 0));
  IF new_key <> old_key AND EXISTS (
    SELECT 1 FROM public.list_journal_tag_members(new_name) WHERE included
  ) THEN
    RAISE EXCEPTION 'A tag with that name already exists.';
  END IF;

  -- The table and column names come from this fixed list. Every update
  -- stays under the caller's RLS policies and the caller's user ID.
  FOR source IN
    SELECT * FROM (VALUES
      ('Book', 'book_journal', 'book_id'),
      ('Author', 'author_journal', 'author_id'),
      ('Series', 'series_journal', 'series_id')
    ) AS sources(entity_type, table_name, entity_column)
  LOOP
    SELECT ARRAY(
      SELECT item.entity_id FROM jsonb_to_recordset(p_added) AS item(entity_type text, entity_id uuid)
      WHERE item.entity_type = source.entity_type AND item.entity_id IS NOT NULL
    ), ARRAY(
      SELECT item.entity_id FROM jsonb_to_recordset(p_removed) AS item(entity_type text, entity_id uuid)
      WHERE item.entity_type = source.entity_type AND item.entity_id IS NOT NULL
    ) INTO added_ids, removed_ids;

    EXECUTE format($query$
      UPDATE public.%I AS entry
      SET tags = nullif(ARRAY(
        SELECT tag.value
        FROM unnest(entry.tags) WITH ORDINALITY AS tag(value, position)
        WHERE public.journal_tag_key(tag.value) IS DISTINCT FROM $2
        ORDER BY tag.position
      ) || CASE WHEN $3 IS NOT NULL AND NOT entry.%I = ANY($5)
        THEN ARRAY[$3] ELSE ARRAY[]::text[] END, ARRAY[]::text[])
      WHERE entry.user_id = $1 AND (
        EXISTS (
          SELECT 1 FROM unnest(entry.tags) AS tag(value)
          WHERE public.journal_tag_key(tag.value) = $2
        ) AND ($3 IS NULL OR $6 OR entry.%I = ANY($5))
        OR $3 IS NOT NULL AND entry.%I = ANY($4)
      )
    $query$, source.table_name, source.entity_column, source.entity_column, source.entity_column)
    USING owner_id, old_key, new_name, added_ids, removed_ids, new_name <> btrim(p_tag);
  END LOOP;
END
$$;

REVOKE ALL ON FUNCTION public.journal_tag_key(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_journal_tag_members(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.manage_journal_tag(text, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.journal_tag_key(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_journal_tag_members(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_journal_tag(text, text, jsonb, jsonb) TO authenticated;
