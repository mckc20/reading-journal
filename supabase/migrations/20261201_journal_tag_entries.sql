CREATE OR REPLACE FUNCTION public.list_journal_tag_entries(p_tag text)
RETURNS TABLE (
  entity_type text, entity_id uuid, entry_id uuid, entry_date date,
  content text, label text, included boolean
)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT entries.entity_type, entries.entity_id, entries.entry_id, entries.entry_date, entries.content,
    CASE WHEN EXISTS (
      SELECT 1 FROM unnest(entries.tags) AS tag(value)
      WHERE public.journal_tag_key(tag.value) = 'review'
    ) THEN 'review' ELSE entries.label END,
    EXISTS (
      SELECT 1 FROM unnest(entries.tags) AS tag(value)
      WHERE public.journal_tag_key(tag.value) = public.journal_tag_key(p_tag)
    )
  FROM (
    SELECT 'Book' AS entity_type, book_id AS entity_id, id AS entry_id, entry_date, content, label::text, tags
    FROM public.book_journal WHERE user_id = auth.uid()
    UNION ALL
    SELECT 'Author', author_id, id, entry_date, content, label::text, tags
    FROM public.author_journal WHERE user_id = auth.uid()
    UNION ALL
    SELECT 'Series', series_id, id, entry_date, content, label::text, tags
    FROM public.series_journal WHERE user_id = auth.uid()
  ) AS entries
$$;

CREATE OR REPLACE FUNCTION public.manage_journal_tag_entries(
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
  new_name text := btrim(p_name);
  new_key text := public.journal_tag_key(new_name);
  source record;
  added_ids uuid[];
  removed_ids uuid[];
BEGIN
  -- Reuse the existing validation, lock, and global rename or delete.
  -- Entry-specific changes are part of the same transaction.
  PERFORM public.manage_journal_tag(p_tag, p_name);
  IF new_name IS NULL THEN RETURN; END IF;

  FOR source IN
    SELECT * FROM (VALUES
      ('Book', 'book_journal'),
      ('Author', 'author_journal'),
      ('Series', 'series_journal')
    ) AS sources(entity_type, table_name)
  LOOP
    SELECT ARRAY(
      SELECT item.entry_id FROM jsonb_to_recordset(p_added) AS item(entity_type text, entry_id uuid)
      WHERE item.entity_type = source.entity_type AND item.entry_id IS NOT NULL
    ), ARRAY(
      SELECT item.entry_id FROM jsonb_to_recordset(p_removed) AS item(entity_type text, entry_id uuid)
      WHERE item.entity_type = source.entity_type AND item.entry_id IS NOT NULL
    ) INTO added_ids, removed_ids;
    IF cardinality(added_ids) = 0 AND cardinality(removed_ids) = 0 THEN CONTINUE; END IF;

    EXECUTE format($query$
      UPDATE public.%I AS entry
      SET tags = CASE WHEN entry.id = ANY($5) THEN nullif(ARRAY(
        SELECT tag.value
        FROM unnest(entry.tags) WITH ORDINALITY AS tag(value, position)
        WHERE public.journal_tag_key(tag.value) IS DISTINCT FROM $2
        ORDER BY tag.position
      ), ARRAY[]::text[]) ELSE array_append(entry.tags, $3) END
      WHERE entry.user_id = $1 AND (entry.id = ANY($4) OR entry.id = ANY($5))
        AND (entry.id = ANY($5)) = EXISTS (
          SELECT 1 FROM unnest(entry.tags) AS tag(value)
          WHERE public.journal_tag_key(tag.value) = $2
        )
    $query$, source.table_name)
    USING owner_id, new_key, new_name, added_ids, removed_ids;
  END LOOP;
END
$$;

REVOKE ALL ON FUNCTION public.list_journal_tag_entries(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.manage_journal_tag_entries(text, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_journal_tag_entries(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_journal_tag_entries(text, text, jsonb, jsonb) TO authenticated;
