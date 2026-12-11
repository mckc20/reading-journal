CREATE TABLE IF NOT EXISTS public.standalone_journal (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id  text NOT NULL UNIQUE DEFAULT lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_entry_id uuid,
  label      text NOT NULL DEFAULT 'note' CHECK (label IN ('quote','review','note')),
  attribution text,
  content    text NOT NULL CHECK (length(btrim(content)) > 0),
  tags       text[],
  page_start integer CHECK (page_start IS NULL OR page_start > 0),
  is_favorite boolean NOT NULL DEFAULT false,
  entry_date  date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT standalone_journal_owner_entry_key UNIQUE (user_id, id),
  CONSTRAINT standalone_journal_parent_owner_fkey FOREIGN KEY (user_id, parent_entry_id)
    REFERENCES public.standalone_journal(user_id, id) ON DELETE CASCADE,
  CHECK (parent_entry_id IS NULL OR parent_entry_id <> id)
);

CREATE OR REPLACE FUNCTION public.generate_journal_entry_public_id()
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  candidate text;
BEGIN
  LOOP
    candidate := lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.book_journal WHERE public_id = candidate)
      AND NOT EXISTS (SELECT 1 FROM public.series_journal WHERE public_id = candidate)
      AND NOT EXISTS (SELECT 1 FROM public.author_journal WHERE public_id = candidate)
      AND NOT EXISTS (SELECT 1 FROM public.standalone_journal WHERE public_id = candidate);
  END LOOP;

  RETURN candidate;
END;
$$;

CREATE OR REPLACE FUNCTION public.ensure_journal_entry_public_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.public_id IS NULL OR btrim(NEW.public_id) = '' THEN
    NEW.public_id := public.generate_journal_entry_public_id();
  END IF;

  NEW.public_id := btrim(NEW.public_id);

  IF EXISTS (
    SELECT 1 FROM public.book_journal
    WHERE public_id = NEW.public_id
      AND (TG_TABLE_NAME <> 'book_journal' OR id <> NEW.id)
  ) OR EXISTS (
    SELECT 1 FROM public.series_journal
    WHERE public_id = NEW.public_id
      AND (TG_TABLE_NAME <> 'series_journal' OR id <> NEW.id)
  ) OR EXISTS (
    SELECT 1 FROM public.author_journal
    WHERE public_id = NEW.public_id
      AND (TG_TABLE_NAME <> 'author_journal' OR id <> NEW.id)
  ) OR EXISTS (
    SELECT 1 FROM public.standalone_journal
    WHERE public_id = NEW.public_id
      AND (TG_TABLE_NAME <> 'standalone_journal' OR id <> NEW.id)
  ) THEN
    RAISE unique_violation USING MESSAGE = 'journal entry public_id must be unique';
  END IF;

  RETURN NEW;
END;
$$;

ALTER TABLE public.standalone_journal
  ALTER COLUMN public_id SET DEFAULT public.generate_journal_entry_public_id();

CREATE INDEX standalone_journal_parent_entry_idx ON public.standalone_journal(parent_entry_id);
ALTER TABLE public.standalone_journal ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.standalone_journal TO authenticated;
GRANT SELECT ON public.standalone_journal TO service_role;

CREATE POLICY "standalone_journal: owner access"
  ON public.standalone_journal TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER standalone_journal_ensure_public_id
  BEFORE INSERT OR UPDATE OF public_id ON public.standalone_journal
  FOR EACH ROW EXECUTE FUNCTION public.ensure_journal_entry_public_id();

CREATE TRIGGER standalone_journal_set_updated_at
  BEFORE UPDATE ON public.standalone_journal
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.journal_entry_media
  DROP CONSTRAINT journal_entry_media_journal_entry_source_check,
  ADD CONSTRAINT journal_entry_media_journal_entry_source_check
    CHECK (journal_entry_source IN ('book_note','series_note','author_note','standalone_note'));

ALTER TABLE public.journal_entry_visibility
  DROP CONSTRAINT journal_entry_visibility_entity_type_check,
  DROP CONSTRAINT journal_entry_visibility_source_check,
  ADD CONSTRAINT journal_entry_visibility_entity_type_check
    CHECK (entity_type IN ('Book','Series','Author','Standalone')),
  ADD CONSTRAINT journal_entry_visibility_source_check
    CHECK (source IN ('book_note','series_note','author_note','standalone_note','generated_book_event'));

CREATE OR REPLACE FUNCTION public.user_owns_journal_entry(
  entry_source text,
  entry_id uuid,
  owner_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE entry_source
    WHEN 'book_note' THEN EXISTS (
      SELECT 1 FROM public.book_journal
      WHERE id = entry_id AND user_id = owner_id
    )
    WHEN 'series_note' THEN EXISTS (
      SELECT 1 FROM public.series_journal
      WHERE id = entry_id AND user_id = owner_id
    )
    WHEN 'author_note' THEN EXISTS (
      SELECT 1 FROM public.author_journal
      WHERE id = entry_id AND user_id = owner_id
    )
    WHEN 'standalone_note' THEN EXISTS (
      SELECT 1 FROM public.standalone_journal
      WHERE id = entry_id AND user_id = owner_id
    )
    ELSE false
  END
$$;

CREATE TRIGGER standalone_journal_delete_media_links
  BEFORE DELETE ON public.standalone_journal
  FOR EACH ROW EXECUTE FUNCTION public.delete_journal_entry_media_links('standalone_note');

CREATE FUNCTION public.delete_standalone_journal_visibility()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  DELETE FROM public.journal_entry_visibility
  WHERE user_id = OLD.user_id AND entity_type = 'Standalone' AND source = 'standalone_note'
    AND entity_id = OLD.id AND source_id = OLD.id::text;
  RETURN OLD;
END;
$$;

CREATE TRIGGER standalone_journal_delete_visibility
  BEFORE DELETE ON public.standalone_journal
  FOR EACH ROW EXECUTE FUNCTION public.delete_standalone_journal_visibility();

-- A concurrent reply waits for reassignment before reading its parent's target.
CREATE OR REPLACE FUNCTION public.inherit_book_journal_reply_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  parent_record public.book_journal%ROWTYPE;
BEGIN
  IF NEW.parent_entry_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO parent_record
  FROM public.book_journal
  WHERE id = NEW.parent_entry_id
  FOR SHARE;

  IF NOT FOUND OR parent_record.user_id <> NEW.user_id THEN
    RAISE EXCEPTION 'Journal parent is unavailable.' USING ERRCODE = '42501';
  END IF;

  NEW.user_id := parent_record.user_id;
  NEW.book_id := parent_record.book_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.inherit_series_journal_reply_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  parent_record public.series_journal%ROWTYPE;
BEGIN
  IF NEW.parent_entry_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO parent_record
  FROM public.series_journal
  WHERE id = NEW.parent_entry_id
  FOR SHARE;

  IF NOT FOUND OR parent_record.user_id <> NEW.user_id THEN
    RAISE EXCEPTION 'Journal parent is unavailable.' USING ERRCODE = '42501';
  END IF;

  NEW.user_id := parent_record.user_id;
  NEW.series_id := parent_record.series_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.inherit_author_journal_reply_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  parent_record public.author_journal%ROWTYPE;
BEGIN
  IF NEW.parent_entry_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO parent_record
  FROM public.author_journal
  WHERE id = NEW.parent_entry_id
  FOR SHARE;

  IF NOT FOUND OR parent_record.user_id <> NEW.user_id THEN
    RAISE EXCEPTION 'Journal parent is unavailable.' USING ERRCODE = '42501';
  END IF;

  NEW.user_id := parent_record.user_id;
  NEW.author_id := parent_record.author_id;
  RETURN NEW;
END;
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
    SELECT 'Standalone', id, tags FROM public.standalone_journal WHERE user_id = auth.uid()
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
      ('Series', 'series_journal', 'series_id'),
      ('Standalone', 'standalone_journal', 'id')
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
    UNION ALL
    SELECT 'Standalone', id, id, entry_date, content, label::text, tags
    FROM public.standalone_journal WHERE user_id = auth.uid()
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
      ('Series', 'series_journal'),
      ('Standalone', 'standalone_journal')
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

CREATE FUNCTION public.reassign_journal_thread(
  p_source text, p_entry_id uuid, p_target_id uuid, p_fields jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  owner_id uuid := auth.uid();
  journal_table text;
  target_table text;
  target_column text;
  scope_type text;
  original_target uuid;
  target_exists boolean;
  parent_id uuid;
  entry_tags text[];
  thread_ids uuid[] := ARRAY[p_entry_id];
  level_ids uuid[] := ARRAY[p_entry_id];
  saved jsonb;
BEGIN
  SELECT spec.journal_table, spec.target_table, spec.target_column, spec.scope_type
    INTO journal_table, target_table, target_column, scope_type
  FROM (VALUES
    ('book_note', 'book_journal', 'books', 'book_id', 'Book'),
    ('series_note', 'series_journal', 'series', 'series_id', 'Series'),
    ('author_note', 'author_journal', 'authors', 'author_id', 'Author')
  ) AS spec(source, journal_table, target_table, target_column, scope_type)
  WHERE spec.source = p_source;

  IF owner_id IS NULL OR journal_table IS NULL THEN
    RAISE EXCEPTION 'This journal entry cannot be reassigned.' USING ERRCODE = '42501';
  END IF;

  EXECUTE format('SELECT true FROM public.%I WHERE id = $1 AND user_id = $2 FOR KEY SHARE', target_table)
    INTO target_exists USING p_target_id, owner_id;
  IF target_exists IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Choose an available destination.' USING ERRCODE = '42501';
  END IF;

  EXECUTE format('SELECT %I, parent_entry_id, tags FROM public.%I WHERE id = $1 AND user_id = $2 FOR UPDATE',
    target_column, journal_table)
    INTO original_target, parent_id, entry_tags USING p_entry_id, owner_id;
  IF original_target IS NULL THEN
    RAISE EXCEPTION 'Journal entry is unavailable.' USING ERRCODE = '42501';
  END IF;
  IF parent_id IS NOT NULL OR EXISTS (
    SELECT 1 FROM unnest(entry_tags) AS tag
    WHERE starts_with(tag, '__journal:generated-event:') OR starts_with(tag, '__journal:reading-log:')
  ) THEN
    RAISE EXCEPTION 'Detach this note before changing its linked item.';
  END IF;

  -- Lock each level before reading its children so new replies cannot be missed.
  WHILE cardinality(level_ids) > 0 LOOP
    EXECUTE format(
      'SELECT ARRAY(SELECT id FROM public.%I WHERE user_id = $1 AND parent_entry_id = ANY($2)
       AND id <> ALL($3) ORDER BY id FOR UPDATE)', journal_table
    ) INTO level_ids USING owner_id, level_ids, thread_ids;
    thread_ids := thread_ids || level_ids;
  END LOOP;

  EXECUTE format('UPDATE public.%I SET %I = $1 WHERE user_id = $2 AND id = ANY($3)',
    journal_table, target_column)
    USING p_target_id, owner_id, thread_ids;

  EXECUTE format($query$
    UPDATE public.%I AS entry
    SET label = fields.label, attribution = fields.attribution, content = fields.content,
        tags = fields.tags, page_start = fields.page_start, entry_date = fields.entry_date, updated_at = now()
    FROM jsonb_to_record($1) AS fields(
      label text, attribution text, content text, tags text[], page_start integer, entry_date date
    )
    WHERE entry.id = $2 AND entry.user_id = $3
    RETURNING to_jsonb(entry)
  $query$, journal_table) INTO saved USING p_fields, p_entry_id, owner_id;

  IF original_target <> p_target_id THEN
    WITH moved AS (
      DELETE FROM public.journal_entry_visibility
      WHERE user_id = owner_id AND entity_type = scope_type AND entity_id = original_target
        AND source = p_source AND source_id = ANY(thread_ids::text[])
      RETURNING user_id, entity_type, source, source_id, hidden_at, created_at
    )
    INSERT INTO public.journal_entry_visibility (user_id, entity_type, entity_id, source, source_id, hidden_at, created_at)
    SELECT user_id, entity_type, p_target_id, source, source_id, hidden_at, created_at FROM moved
    ON CONFLICT (user_id, entity_type, entity_id, source, source_id) DO NOTHING;
  END IF;

  RETURN saved;
END;
$$;

REVOKE ALL ON FUNCTION public.reassign_journal_thread(text, uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reassign_journal_thread(text, uuid, uuid, jsonb) TO authenticated;
NOTIFY pgrst, 'reload schema';
