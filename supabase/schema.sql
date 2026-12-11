-- ============================================================
-- READING JOURNAL — SCHEMA + ROW LEVEL SECURITY
-- Run once in Supabase SQL Editor (Dashboard → SQL Editor → New query).
-- ============================================================

-- ── SERIES (must come before books — FK dependency) ───────
CREATE TABLE IF NOT EXISTS series (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name            text NOT NULL,
  description     text,
  status          text NOT NULL DEFAULT 'ongoing'
                    CHECK (status IN ('ongoing', 'completed')),
  is_favorite     boolean NOT NULL DEFAULT false,
  is_wishlist_only boolean NOT NULL DEFAULT false,
  cover_url       text,
  journal_content text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ── AUTHORS ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS authors (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (btrim(name) <> ''),
  photo_url     text,
  bio           text,
  is_favorite   boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- ── BOOKS ─────────────────────────────────────────────────
-- Uses CHECK constraints rather than PG enums so adding new
-- values never requires a schema migration.
CREATE TABLE IF NOT EXISTS books (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title           text NOT NULL,
  genres          text[],
  status          text NOT NULL DEFAULT 'To Read'
                    CHECK (status IN ('Wishlist','To Read','Up Next','Reading','Paused','Finished','DNF')),
  cover_url       text,
  rating          smallint CHECK (rating BETWEEN 1 AND 5),
  is_favorite     boolean NOT NULL DEFAULT false,
  current_page    integer CHECK (current_page >= 0),
  total_pages     integer CHECK (total_pages > 0),
  date_started    date,
  date_finished   date,
  language        text CHECK (language IN ('German','Spanish','English')),
  source          text CHECK (source IN ('Owned','Family','Friends','Library')),
  format          text CHECK (format IN ('eBook','Audiobook','Paperback','Hardcover')),
  isbn            text,
  publication_date date,
  description     text,
  metadata_source text CHECK (metadata_source IN ('open_library','google_books')),
  metadata_source_url text,
  price           numeric(10,2) CHECK (price >= 0),
  purchase_url    text,
  series_id       uuid REFERENCES series(id) ON DELETE SET NULL,
  volume_number   numeric CHECK (volume_number > 0),
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ── GENRES ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS genres (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (btrim(name) <> ''),
  description text,
  parent_id  uuid REFERENCES genres(id) ON DELETE CASCADE,
  user_id    uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  is_system  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (is_system = true AND user_id IS NULL)
    OR (is_system = false AND user_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS book_genres (
  book_id  uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  genre_id uuid NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
  PRIMARY KEY (book_id, genre_id)
);

CREATE TABLE IF NOT EXISTS book_authors (
  book_id   uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
  position  integer NOT NULL CHECK (position >= 0),
  PRIMARY KEY (book_id, author_id),
  UNIQUE (book_id, position)
);

DO $$
DECLARE
  genre_record record;
  parent_genre_id uuid;
BEGIN
  FOR genre_record IN
    SELECT *
    FROM (
      VALUES
        ('Fiction', NULL, 0),
        ('Non-Fiction', NULL, 0),
        ('Age Target', NULL, 0),

        ('Literary Fiction', 'Fiction', 1),
        ('Contemporary Fiction', 'Fiction', 1),
        ('Historical Fiction', 'Fiction', 1),
        ('Romance', 'Fiction', 1),
        ('Mystery & Crime', 'Fiction', 1),
        ('Thriller & Suspense', 'Fiction', 1),
        ('Science Fiction', 'Fiction', 1),
        ('Fantasy', 'Fiction', 1),
        ('Horror', 'Fiction', 1),
        ('Action & Adventure', 'Fiction', 1),
        ('Humor & Satire', 'Fiction', 1),

        ('Biography & Memoir', 'Non-Fiction', 1),
        ('History', 'Non-Fiction', 1),
        ('True Crime', 'Non-Fiction', 1),
        ('Politics & Current Events', 'Non-Fiction', 1),
        ('Self-Help & Personal Development', 'Non-Fiction', 1),
        ('Business & Economics', 'Non-Fiction', 1),
        ('Science & Technology', 'Non-Fiction', 1),
        ('Philosophy & Spirituality', 'Non-Fiction', 1),
        ('Health & Wellness', 'Non-Fiction', 1),
        ('Travel', 'Non-Fiction', 1),
        ('Cookbooks & Food', 'Non-Fiction', 1),
        ('Art, Photography & Design', 'Non-Fiction', 1),
        ('Essays & Anthologies', 'Non-Fiction', 1),

        ('Children''s', 'Age Target', 1),
        ('Middle Grade', 'Age Target', 1),
        ('Young Adult', 'Age Target', 1),
        ('New Adult', 'Age Target', 1),
        ('Adult', 'Age Target', 1),

        ('Space Opera', 'Science Fiction', 2),
        ('Dystopian', 'Science Fiction', 2),
        ('Hard Sci-Fi', 'Science Fiction', 2),
        ('High Fantasy', 'Fantasy', 2),
        ('Epic Fantasy', 'Fantasy', 2),
        ('Urban Fantasy', 'Fantasy', 2),
        ('Popular Science', 'Science & Technology', 2),
        ('Nature & Environment', 'Science & Technology', 2)
    ) AS genres_to_seed(name, parent_name, sort_order)
    ORDER BY sort_order, name
  LOOP
    IF genre_record.parent_name IS NULL THEN
      parent_genre_id := NULL;
    ELSE
      SELECT id INTO parent_genre_id
      FROM genres
      WHERE is_system = true
        AND name = genre_record.parent_name
      LIMIT 1;
    END IF;

    INSERT INTO genres (name, parent_id, user_id, is_system)
    VALUES (genre_record.name, parent_genre_id, NULL, true)
    ON CONFLICT DO NOTHING;
  END LOOP;
END $$;

-- ── READING LOGS ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reading_logs (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id              uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  current_page         integer NOT NULL CHECK (current_page >= 0),
  reading_time_minutes integer CHECK (reading_time_minutes >= 0),
  logged_at            timestamptz NOT NULL DEFAULT now()
);

-- ── BOOK PAUSE PERIODS ────────────────────────────────────
CREATE TABLE IF NOT EXISTS book_pause_periods (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id    uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  paused_at  timestamptz NOT NULL DEFAULT now(),
  resumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (resumed_at IS NULL OR resumed_at >= paused_at)
);

-- ── BOOK JOURNAL ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS book_journal (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id  text NOT NULL UNIQUE DEFAULT lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id    uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  parent_entry_id uuid REFERENCES book_journal(id) ON DELETE CASCADE,
  label      text NOT NULL CHECK (label IN ('quote','review','note')),
  attribution text,
  content    text NOT NULL CHECK (length(btrim(content)) > 0),
  tags       text[],
  page_start integer CHECK (page_start IS NULL OR page_start > 0),
  is_favorite boolean NOT NULL DEFAULT false,
  entry_date  date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_entry_id IS NULL OR parent_entry_id <> id)
);

-- ── SERIES JOURNAL ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS series_journal (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id  text NOT NULL UNIQUE DEFAULT lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  series_id  uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  parent_entry_id uuid REFERENCES series_journal(id) ON DELETE CASCADE,
  label      text NOT NULL DEFAULT 'note' CHECK (label IN ('quote', 'note', 'review')),
  attribution text,
  content    text NOT NULL CHECK (length(btrim(content)) > 0),
  tags       text[],
  page_start integer CHECK (page_start IS NULL OR page_start > 0),
  is_favorite boolean NOT NULL DEFAULT false,
  entry_date  date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_entry_id IS NULL OR parent_entry_id <> id)
);

-- ── AUTHOR JOURNAL ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS author_journal (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id  text NOT NULL UNIQUE DEFAULT lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_id  uuid NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
  parent_entry_id uuid REFERENCES author_journal(id) ON DELETE CASCADE,
  label      text NOT NULL DEFAULT 'note' CHECK (label IN ('quote', 'note', 'review')),
  attribution text,
  content    text NOT NULL CHECK (length(btrim(content)) > 0),
  tags       text[],
  page_start integer CHECK (page_start IS NULL OR page_start > 0),
  is_favorite boolean NOT NULL DEFAULT false,
  entry_date  date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_entry_id IS NULL OR parent_entry_id <> id)
);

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

ALTER TABLE book_journal ALTER COLUMN public_id SET DEFAULT generate_journal_entry_public_id();
ALTER TABLE series_journal ALTER COLUMN public_id SET DEFAULT generate_journal_entry_public_id();
ALTER TABLE author_journal ALTER COLUMN public_id SET DEFAULT generate_journal_entry_public_id();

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

DROP TRIGGER IF EXISTS book_journal_ensure_public_id ON book_journal;
CREATE TRIGGER book_journal_ensure_public_id
  BEFORE INSERT OR UPDATE OF public_id ON book_journal
  FOR EACH ROW
  EXECUTE FUNCTION ensure_journal_entry_public_id();

DROP TRIGGER IF EXISTS series_journal_ensure_public_id ON series_journal;
CREATE TRIGGER series_journal_ensure_public_id
  BEFORE INSERT OR UPDATE OF public_id ON series_journal
  FOR EACH ROW
  EXECUTE FUNCTION ensure_journal_entry_public_id();

DROP TRIGGER IF EXISTS author_journal_ensure_public_id ON author_journal;
CREATE TRIGGER author_journal_ensure_public_id
  BEFORE INSERT OR UPDATE OF public_id ON author_journal
  FOR EACH ROW
  EXECUTE FUNCTION ensure_journal_entry_public_id();

-- ── JOURNAL ENTRY VISIBILITY ──────────────────────────────
CREATE TABLE IF NOT EXISTS journal_entry_visibility (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('Book','Series','Author','Standalone')),
  entity_id   uuid NOT NULL,
  source      text NOT NULL CHECK (source IN ('book_note','series_note','author_note','standalone_note','generated_book_event')),
  source_id   text NOT NULL,
  hidden_at   timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, entity_type, entity_id, source, source_id)
);

-- ── JOURNAL MEDIA ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS media_attachments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_path      text NOT NULL,
  thumbnail_path text,
  file_name      text NOT NULL,
  file_type      text NOT NULL CHECK (file_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_size      integer NOT NULL CHECK (file_size > 0),
  width          integer CHECK (width IS NULL OR width > 0),
  height         integer CHECK (height IS NULL OR height > 0),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, file_path)
);

CREATE TABLE IF NOT EXISTS journal_entry_media (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_entry_source text NOT NULL CHECK (journal_entry_source IN ('book_note', 'series_note', 'author_note', 'standalone_note')),
  journal_entry_id    uuid NOT NULL,
  media_attachment_id uuid NOT NULL REFERENCES media_attachments(id) ON DELETE CASCADE,
  position            integer NOT NULL DEFAULT 1 CHECK (position >= 0),
  caption             text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (journal_entry_source, journal_entry_id, media_attachment_id)
);

-- ── PROFILES ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  username text,
  first_name text,
  last_name text,
  avatar_url text,
  bio text,
  timezone text,
  language text,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_username_format_check'
      AND conrelid = 'profiles'::regclass
  ) THEN
    ALTER TABLE profiles
      ADD CONSTRAINT profiles_username_format_check
      CHECK (
        username IS NULL
        OR (
          username = lower(username)
          AND username ~ '^[a-z0-9_]{3,30}$'
        )
      );
  END IF;
END;
$$;

INSERT INTO profiles (id)
SELECT users.id
FROM auth.users AS users
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION handle_new_auth_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO profiles (id)
  VALUES (NEW.id)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_create_profile ON auth.users;

CREATE TRIGGER on_auth_user_created_create_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION handle_new_auth_user_profile();

-- ── USER SETTINGS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  discover jsonb NOT NULL DEFAULT '{
    "reload_interval_number": 2,
    "reload_interval_unit": "day",
    "hide_disliked_recommendations": false,
    "recommendation_count": 6
  }'::jsonb,
  appearance jsonb NOT NULL DEFAULT '{
    "theme": "system",
    "accent_color": "default",
    "compact_mode": false,
    "reduced_animations": false,
    "book_cover_style": "rounded",
    "corner_radius": "medium",
    "font_size": "medium",
    "density": "comfortable"
  }'::jsonb,
  reading jsonb NOT NULL DEFAULT '{
    "default_reading_status": "To Read",
    "reading_pace_calculation": "recent_logs",
    "progress_display": "percentage",
    "reading_streak_enabled": true,
    "reading_streak_goal_days": 7,
    "auto_finish_books": true,
    "estimated_completion_dates": true
  }'::jsonb,
  library jsonb NOT NULL DEFAULT '{
    "default_sorting": "recently_added",
    "default_view": "grid",
    "default_filters": {},
    "show_unfinished_series_first": true,
    "hide_completed_books": false,
    "show_reading_statistics": true
  }'::jsonb,
  collections jsonb NOT NULL DEFAULT '{
    "collection_visibility": "private",
    "automatic_collections": true,
    "smart_collections": true,
    "collection_behavior": "manual_and_smart"
  }'::jsonb,
  notifications jsonb NOT NULL DEFAULT '{
    "reading_reminders": false,
    "weekly_summary": false,
    "daily_goal_reminders": false,
    "chat_notifications": true,
    "goal_completion_notifications": true,
    "friend_activity_notifications": false,
    "new_follower_notifications": false
  }'::jsonb,
  privacy jsonb NOT NULL DEFAULT '{
    "private_account": true,
    "show_reading_activity": false,
    "show_reading_statistics_publicly": false,
    "show_reading_goals_publicly": false,
    "chat_save_receipts": true,
    "allow_followers": false,
    "blocked_users": []
  }'::jsonb,
  backup jsonb NOT NULL DEFAULT '{
    "automatic_backups": false,
    "backup_frequency": "manual",
    "last_backup_at": null
  }'::jsonb,
  last_seen_release_note_version text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(appearance) = 'object'),
  CHECK (jsonb_typeof(reading) = 'object'),
  CHECK (jsonb_typeof(library) = 'object'),
  CHECK (jsonb_typeof(collections) = 'object'),
  CHECK (jsonb_typeof(notifications) = 'object'),
  CHECK (jsonb_typeof(privacy) = 'object'),
  CHECK (jsonb_typeof(backup) = 'object')
);

INSERT INTO user_settings (user_id)
SELECT users.id
FROM auth.users AS users
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_settings_set_updated_at ON user_settings;

CREATE TRIGGER user_settings_set_updated_at
  BEFORE UPDATE ON user_settings
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS authors_set_updated_at ON authors;

CREATE TRIGGER authors_set_updated_at
  BEFORE UPDATE ON authors
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS media_attachments_set_updated_at ON media_attachments;

CREATE TRIGGER media_attachments_set_updated_at
  BEFORE UPDATE ON media_attachments
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION delete_journal_entry_media_links()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  source_name text;
BEGIN
  source_name := TG_ARGV[0];
  DELETE FROM journal_entry_media
  WHERE journal_entry_source = source_name
    AND journal_entry_id = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS book_journal_delete_media_links ON book_journal;

CREATE TRIGGER book_journal_delete_media_links
  BEFORE DELETE ON book_journal
  FOR EACH ROW
  EXECUTE FUNCTION delete_journal_entry_media_links('book_note');

DROP TRIGGER IF EXISTS series_journal_delete_media_links ON series_journal;

CREATE TRIGGER series_journal_delete_media_links
  BEFORE DELETE ON series_journal
  FOR EACH ROW
  EXECUTE FUNCTION delete_journal_entry_media_links('series_note');

DROP TRIGGER IF EXISTS author_journal_delete_media_links ON author_journal;

CREATE TRIGGER author_journal_delete_media_links
  BEFORE DELETE ON author_journal
  FOR EACH ROW
  EXECUTE FUNCTION delete_journal_entry_media_links('author_note');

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

DROP TRIGGER IF EXISTS book_journal_inherit_reply_fields ON book_journal;

CREATE TRIGGER book_journal_inherit_reply_fields
  BEFORE INSERT OR UPDATE OF parent_entry_id ON book_journal
  FOR EACH ROW
  EXECUTE FUNCTION inherit_book_journal_reply_fields();

DROP TRIGGER IF EXISTS series_journal_inherit_reply_fields ON series_journal;

CREATE TRIGGER series_journal_inherit_reply_fields
  BEFORE INSERT OR UPDATE OF parent_entry_id ON series_journal
  FOR EACH ROW
  EXECUTE FUNCTION inherit_series_journal_reply_fields();

DROP TRIGGER IF EXISTS author_journal_inherit_reply_fields ON author_journal;

CREATE TRIGGER author_journal_inherit_reply_fields
  BEFORE INSERT OR UPDATE OF parent_entry_id ON author_journal
  FOR EACH ROW
  EXECUTE FUNCTION inherit_author_journal_reply_fields();

-- ── GROUPS ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  avatar_url text,
  created_by uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'group'
    CHECK (kind IN ('direct', 'group')),
  direct_pair_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_memberships (
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'admin', 'member')),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'invited')),
  last_read_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS group_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  content text NOT NULL DEFAULT '',
  attachment_type text CHECK (attachment_type IN ('book', 'note', 'author', 'series')),
  attachment_payload jsonb,
  reply_to_message_id uuid REFERENCES group_messages(id) ON DELETE SET NULL,
  reply_snapshot jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  CHECK (
    deleted_at IS NOT NULL
    OR length(btrim(content)) > 0
    OR (
      attachment_type IS NOT NULL
      AND attachment_payload IS NOT NULL
      AND jsonb_typeof(attachment_payload) = 'object'
    )
  )
);

-- ── INDEXES ───────────────────────────────────────────────
-- All queries are scoped by user_id; compound index on status
-- supports the "currently reading" dashboard card query.
CREATE INDEX IF NOT EXISTS books_user_id_idx        ON books(user_id);
CREATE INDEX IF NOT EXISTS books_status_idx         ON books(user_id, status);
CREATE INDEX IF NOT EXISTS authors_user_id_idx      ON authors(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS authors_unique_user_name_idx
  ON authors (user_id, lower(name));
CREATE INDEX IF NOT EXISTS authors_is_favorite_idx  ON authors(user_id, is_favorite);
CREATE INDEX IF NOT EXISTS genres_parent_id_idx     ON genres(parent_id);
CREATE INDEX IF NOT EXISTS genres_user_id_idx       ON genres(user_id);
CREATE INDEX IF NOT EXISTS genres_is_system_idx     ON genres(is_system);
CREATE INDEX IF NOT EXISTS book_genres_genre_id_idx ON book_genres(genre_id);
CREATE INDEX IF NOT EXISTS book_authors_author_id_idx ON book_authors(author_id);
CREATE INDEX IF NOT EXISTS book_authors_book_id_idx   ON book_authors(book_id);
CREATE INDEX IF NOT EXISTS series_user_id_idx       ON series(user_id);
CREATE INDEX IF NOT EXISTS reading_logs_user_id_idx ON reading_logs(user_id);
CREATE INDEX IF NOT EXISTS reading_logs_book_id_idx ON reading_logs(book_id);
CREATE INDEX IF NOT EXISTS book_pause_periods_user_id_idx ON book_pause_periods(user_id);
CREATE INDEX IF NOT EXISTS book_pause_periods_book_id_idx ON book_pause_periods(book_id);
CREATE UNIQUE INDEX IF NOT EXISTS book_pause_periods_open_book_idx
  ON book_pause_periods(book_id)
  WHERE resumed_at IS NULL;
CREATE INDEX IF NOT EXISTS book_journal_user_id_idx ON book_journal(user_id);
CREATE INDEX IF NOT EXISTS book_journal_book_id_idx ON book_journal(book_id);
CREATE INDEX IF NOT EXISTS book_journal_parent_entry_id_idx ON book_journal(parent_entry_id);
CREATE INDEX IF NOT EXISTS book_journal_book_created_at_idx ON book_journal(book_id, created_at DESC);
CREATE INDEX IF NOT EXISTS book_journal_book_entry_date_idx ON book_journal(book_id, entry_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS series_journal_user_id_idx ON series_journal(user_id);
CREATE INDEX IF NOT EXISTS series_journal_series_id_idx ON series_journal(series_id);
CREATE INDEX IF NOT EXISTS series_journal_parent_entry_id_idx ON series_journal(parent_entry_id);
CREATE INDEX IF NOT EXISTS series_journal_series_entry_date_idx ON series_journal(series_id, entry_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS author_journal_user_id_idx ON author_journal(user_id);
CREATE INDEX IF NOT EXISTS author_journal_author_id_idx ON author_journal(author_id);
CREATE INDEX IF NOT EXISTS author_journal_parent_entry_id_idx ON author_journal(parent_entry_id);
CREATE INDEX IF NOT EXISTS author_journal_author_entry_date_idx ON author_journal(author_id, entry_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS journal_entry_visibility_entity_idx
  ON journal_entry_visibility(user_id, entity_type, entity_id);
CREATE INDEX IF NOT EXISTS media_attachments_user_id_idx
  ON media_attachments(user_id);
CREATE INDEX IF NOT EXISTS journal_entry_media_entry_idx
  ON journal_entry_media(journal_entry_source, journal_entry_id, position, created_at);
CREATE INDEX IF NOT EXISTS journal_entry_media_media_attachment_id_idx
  ON journal_entry_media(media_attachment_id);
CREATE INDEX IF NOT EXISTS profiles_created_at_idx ON profiles(created_at);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_unique_idx ON profiles (lower(username)) WHERE username IS NOT NULL;
CREATE INDEX IF NOT EXISTS groups_created_by_idx ON groups(created_by);
CREATE INDEX IF NOT EXISTS groups_kind_idx ON groups(kind);
CREATE UNIQUE INDEX IF NOT EXISTS groups_direct_pair_key_unique_idx
  ON groups (direct_pair_key)
  WHERE kind = 'direct';
CREATE INDEX IF NOT EXISTS group_memberships_user_id_idx ON group_memberships(user_id);
CREATE INDEX IF NOT EXISTS group_memberships_group_id_idx ON group_memberships(group_id);
CREATE INDEX IF NOT EXISTS group_memberships_last_read_at_idx ON group_memberships(group_id, last_read_at);
CREATE INDEX IF NOT EXISTS group_messages_group_created_at_idx ON group_messages(group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS group_messages_sender_id_idx ON group_messages(sender_id);
CREATE INDEX IF NOT EXISTS group_messages_attachment_type_idx
  ON group_messages(attachment_type)
  WHERE attachment_type IS NOT NULL;
CREATE INDEX IF NOT EXISTS group_messages_reply_to_message_id_idx
  ON group_messages(reply_to_message_id)
  WHERE reply_to_message_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS genres_unique_system_sibling_name_idx
  ON genres (COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name))
  WHERE is_system = true;

CREATE UNIQUE INDEX IF NOT EXISTS genres_unique_user_sibling_name_idx
  ON genres (user_id, COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name))
  WHERE is_system = false;

-- ── ROW LEVEL SECURITY ────────────────────────────────────
ALTER TABLE series       ENABLE ROW LEVEL SECURITY;
ALTER TABLE authors      ENABLE ROW LEVEL SECURITY;
ALTER TABLE books        ENABLE ROW LEVEL SECURITY;
ALTER TABLE genres       ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_genres  ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE reading_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_pause_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE series_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE author_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entry_visibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entry_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS authors_select_own ON authors;
CREATE POLICY authors_select_own
  ON authors
  FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS authors_insert_own ON authors;
CREATE POLICY authors_insert_own
  ON authors
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS authors_update_own ON authors;
CREATE POLICY authors_update_own
  ON authors
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS authors_delete_own ON authors;
CREATE POLICY authors_delete_own
  ON authors
  FOR DELETE
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS book_authors_select_own ON book_authors;
CREATE POLICY book_authors_select_own
  ON book_authors
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_authors.book_id
        AND books.user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM authors
      WHERE authors.id = book_authors.author_id
        AND authors.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS book_authors_insert_own ON book_authors;
CREATE POLICY book_authors_insert_own
  ON book_authors
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_authors.book_id
        AND books.user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM authors
      WHERE authors.id = book_authors.author_id
        AND authors.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS book_authors_update_own ON book_authors;
CREATE POLICY book_authors_update_own
  ON book_authors
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_authors.book_id
        AND books.user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM authors
      WHERE authors.id = book_authors.author_id
        AND authors.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_authors.book_id
        AND books.user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM authors
      WHERE authors.id = book_authors.author_id
        AND authors.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS book_authors_delete_own ON book_authors;
CREATE POLICY book_authors_delete_own
  ON book_authors
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_authors.book_id
        AND books.user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM authors
      WHERE authors.id = book_authors.author_id
        AND authors.user_id = auth.uid()
    )
  );

DROP VIEW IF EXISTS public_profiles;

CREATE OR REPLACE FUNCTION is_active_group_member(group_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM group_memberships
    WHERE group_id = group_uuid
      AND user_id = user_uuid
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION can_manage_group(group_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM group_memberships
    WHERE group_id = group_uuid
      AND user_id = user_uuid
      AND role IN ('owner', 'admin')
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION is_group_owner(group_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM group_memberships
    WHERE group_id = group_uuid
      AND user_id = user_uuid
      AND role = 'owner'
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION is_group_creator(group_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM groups
    WHERE id = group_uuid
      AND created_by = user_uuid
  );
$$;

CREATE OR REPLACE FUNCTION direct_pair_key_for(first_user_id uuid, second_user_id uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN first_user_id < second_user_id THEN first_user_id::text || ':' || second_user_id::text
    ELSE second_user_id::text || ':' || first_user_id::text
  END;
$$;

CREATE OR REPLACE FUNCTION prevent_invalid_direct_group_membership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  group_kind text;
  active_member_count integer;
BEGIN
  SELECT kind INTO group_kind
  FROM groups
  WHERE id = NEW.group_id;

  IF group_kind <> 'direct' OR NEW.status <> 'active' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT count(*) INTO active_member_count
    FROM group_memberships
    WHERE group_id = NEW.group_id
      AND status = 'active';
  ELSE
    SELECT count(*) INTO active_member_count
    FROM group_memberships
    WHERE group_id = NEW.group_id
      AND status = 'active'
      AND user_id <> OLD.user_id;
  END IF;

  IF active_member_count >= 2 THEN
    RAISE EXCEPTION 'Direct chats can only have two active members.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS group_memberships_prevent_invalid_direct ON group_memberships;

CREATE TRIGGER group_memberships_prevent_invalid_direct
  BEFORE INSERT OR UPDATE OF status ON group_memberships
  FOR EACH ROW
  EXECUTE FUNCTION prevent_invalid_direct_group_membership();

CREATE OR REPLACE FUNCTION set_group_message_update_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();

  IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
    NEW.content = '';
  ELSIF NEW.deleted_at IS NULL AND NEW.content IS DISTINCT FROM OLD.content THEN
    NEW.edited_at = now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS group_messages_set_update_fields ON group_messages;

CREATE TRIGGER group_messages_set_update_fields
  BEFORE UPDATE ON group_messages
  FOR EACH ROW
  EXECUTE FUNCTION set_group_message_update_fields();

CREATE OR REPLACE FUNCTION search_public_profiles(search_query text)
RETURNS TABLE (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT profiles.id, profiles.username, profiles.display_name, profiles.avatar_url, profiles.created_at
  FROM profiles
  WHERE auth.uid() IS NOT NULL
    AND profiles.id <> auth.uid()
    AND length(btrim(search_query)) >= 2
    AND (
      profiles.username ILIKE '%' || lower(btrim(search_query)) || '%'
      OR profiles.display_name ILIKE '%' || btrim(search_query) || '%'
    )
  ORDER BY profiles.username NULLS LAST, profiles.display_name NULLS LAST
  LIMIT 8;
$$;

GRANT EXECUTE ON FUNCTION search_public_profiles(text) TO authenticated;

CREATE OR REPLACE FUNCTION get_public_profile_by_username(username_query text)
RETURNS TABLE (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT profiles.id, profiles.username, profiles.display_name, profiles.avatar_url, profiles.created_at
  FROM profiles
  WHERE auth.uid() IS NOT NULL
    AND profiles.username = lower(btrim(username_query))
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION get_public_profile_by_username(text) TO authenticated;

CREATE OR REPLACE FUNCTION get_public_profiles(profile_ids uuid[])
RETURNS TABLE (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT profiles.id, profiles.username, profiles.display_name, profiles.avatar_url, profiles.created_at
  FROM profiles
  WHERE auth.uid() IS NOT NULL
    AND profiles.id = ANY(profile_ids);
$$;

GRANT EXECUTE ON FUNCTION get_public_profiles(uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION create_group_with_owner(
  group_name text,
  group_description text DEFAULT NULL,
  group_avatar_url text DEFAULT NULL
)
RETURNS SETOF groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  new_group_id uuid := gen_random_uuid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in.';
  END IF;

  IF NULLIF(btrim(group_name), '') IS NULL THEN
    RAISE EXCEPTION 'Group name is required.';
  END IF;

  INSERT INTO profiles (id)
  VALUES (current_user_id)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO groups (id, name, description, avatar_url, created_by, kind)
  VALUES (
    new_group_id,
    btrim(group_name),
    NULLIF(btrim(group_description), ''),
    NULLIF(btrim(group_avatar_url), ''),
    current_user_id,
    'group'
  );

  INSERT INTO group_memberships (group_id, user_id, role, status, last_read_at)
  VALUES (new_group_id, current_user_id, 'owner', 'active', now());

  RETURN QUERY
  SELECT g.*
  FROM groups AS g
  WHERE g.id = new_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_group_with_owner(text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION create_or_get_direct_group(other_user_id uuid)
RETURNS SETOF groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  pair_key text;
  existing_group_id uuid;
  new_group_id uuid := gen_random_uuid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in.';
  END IF;

  IF other_user_id IS NULL OR other_user_id = current_user_id THEN
    RAISE EXCEPTION 'Choose another user to start a chat.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = other_user_id) THEN
    RAISE EXCEPTION 'No app user exists for that profile.';
  END IF;

  INSERT INTO profiles (id)
  VALUES (current_user_id)
  ON CONFLICT (id) DO NOTHING;

  pair_key := direct_pair_key_for(current_user_id, other_user_id);

  SELECT id INTO existing_group_id
  FROM groups
  WHERE kind = 'direct'
    AND direct_pair_key = pair_key
  LIMIT 1;

  IF existing_group_id IS NOT NULL THEN
    INSERT INTO group_memberships (group_id, user_id, role, status, last_read_at)
    VALUES
      (existing_group_id, current_user_id, 'member', 'active', now()),
      (existing_group_id, other_user_id, 'member', 'active', NULL)
    ON CONFLICT (group_id, user_id)
    DO UPDATE SET status = 'active';

    RETURN QUERY
    SELECT g.*
    FROM groups AS g
    WHERE g.id = existing_group_id;
    RETURN;
  END IF;

  INSERT INTO groups (id, name, created_by, kind, direct_pair_key)
  VALUES (new_group_id, 'Direct chat', current_user_id, 'direct', pair_key);

  INSERT INTO group_memberships (group_id, user_id, role, status, last_read_at)
  VALUES
    (new_group_id, current_user_id, 'member', 'active', now()),
    (new_group_id, other_user_id, 'member', 'active', NULL);

  RETURN QUERY
  SELECT g.*
  FROM groups AS g
  WHERE g.id = new_group_id;
END;
$$;

GRANT EXECUTE ON FUNCTION create_or_get_direct_group(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION prevent_genre_cycles()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  current_parent uuid;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'A genre cannot be its own parent.';
  END IF;

  current_parent := NEW.parent_id;

  WHILE current_parent IS NOT NULL LOOP
    IF current_parent = NEW.id THEN
      RAISE EXCEPTION 'A genre cannot be moved below one of its own descendants.';
    END IF;

    SELECT parent_id INTO current_parent
    FROM genres
    WHERE id = current_parent;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS genres_prevent_cycles ON genres;

CREATE TRIGGER genres_prevent_cycles
  BEFORE INSERT OR UPDATE OF parent_id ON genres
  FOR EACH ROW
  EXECUTE FUNCTION prevent_genre_cycles();

DROP TRIGGER IF EXISTS genres_set_updated_at ON genres;

CREATE TRIGGER genres_set_updated_at
  BEFORE UPDATE ON genres
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION can_use_genre(genre_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM genres
    WHERE id = genre_uuid
      AND (is_system = true OR user_id = user_uuid)
  );
$$;

CREATE OR REPLACE FUNCTION can_use_genre_parent(parent_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT parent_uuid IS NULL OR can_use_genre(parent_uuid, user_uuid);
$$;

CREATE OR REPLACE FUNCTION pause_book(book_uuid uuid)
RETURNS SETOF books
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id uuid := auth.uid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in.';
  END IF;

  UPDATE books
  SET status = 'Paused'
  WHERE id = book_uuid
    AND user_id = current_user_id
    AND status = 'Reading';

  IF FOUND THEN
    INSERT INTO book_pause_periods (user_id, book_id, paused_at)
    VALUES (current_user_id, book_uuid, now())
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN QUERY
  SELECT books.*
  FROM books
  WHERE id = book_uuid
    AND user_id = current_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION pause_book(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION resume_book(book_uuid uuid)
RETURNS SETOF books
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id uuid := auth.uid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in.';
  END IF;

  UPDATE book_pause_periods
  SET resumed_at = now()
  WHERE book_id = book_uuid
    AND user_id = current_user_id
    AND resumed_at IS NULL;

  UPDATE books
  SET status = 'Reading'
  WHERE id = book_uuid
    AND user_id = current_user_id
    AND status = 'Paused';

  RETURN QUERY
  SELECT books.*
  FROM books
  WHERE id = book_uuid
    AND user_id = current_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION resume_book(uuid) TO authenticated;

-- series
CREATE POLICY "series: owner select" ON series FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "series: owner insert" ON series FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "series: owner update" ON series FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "series: owner delete" ON series FOR DELETE USING (auth.uid() = user_id);

-- books
CREATE POLICY "books: owner select" ON books FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "books: owner insert" ON books FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "books: owner update" ON books FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "books: owner delete" ON books FOR DELETE USING (auth.uid() = user_id);

-- genres
CREATE POLICY "genres: visible select"
  ON genres FOR SELECT
  USING (is_system = true OR auth.uid() = user_id);

-- book_genres
CREATE POLICY "book_genres: owner select"
  ON book_genres FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_genres.book_id
        AND books.user_id = auth.uid()
    )
  );

CREATE POLICY "book_genres: owner insert"
  ON book_genres FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_genres.book_id
        AND books.user_id = auth.uid()
    )
    AND can_use_genre(genre_id, auth.uid())
  );

CREATE POLICY "book_genres: owner delete"
  ON book_genres FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_genres.book_id
        AND books.user_id = auth.uid()
    )
  );

-- reading_logs
CREATE POLICY "reading_logs: owner select" ON reading_logs FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "reading_logs: owner insert" ON reading_logs FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "reading_logs: owner update" ON reading_logs FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "reading_logs: owner delete" ON reading_logs FOR DELETE USING (auth.uid() = user_id);

-- book_pause_periods
CREATE POLICY "book_pause_periods: owner select"
  ON book_pause_periods FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "book_pause_periods: owner insert"
  ON book_pause_periods FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "book_pause_periods: owner update"
  ON book_pause_periods FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "book_pause_periods: owner delete"
  ON book_pause_periods FOR DELETE
  USING (auth.uid() = user_id);

-- book_journal
CREATE POLICY "book_journal: owner select"
  ON book_journal FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "book_journal: owner insert"
  ON book_journal FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_journal.book_id
        AND books.user_id = auth.uid()
    )
  );

CREATE POLICY "book_journal: owner update"
  ON book_journal FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM books
      WHERE books.id = book_journal.book_id
        AND books.user_id = auth.uid()
    )
  );

CREATE POLICY "book_journal: owner delete"
  ON book_journal FOR DELETE
  USING (auth.uid() = user_id);

-- series_journal
CREATE POLICY "series_journal: owner select"
  ON series_journal FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "series_journal: owner insert"
  ON series_journal FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM series
      WHERE series.id = series_journal.series_id
        AND series.user_id = auth.uid()
    )
  );

CREATE POLICY "series_journal: owner update"
  ON series_journal FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM series
      WHERE series.id = series_journal.series_id
        AND series.user_id = auth.uid()
    )
  );

CREATE POLICY "series_journal: owner delete"
  ON series_journal FOR DELETE
  USING (auth.uid() = user_id);

-- author_journal
CREATE POLICY "author_journal: owner select"
  ON author_journal FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "author_journal: owner insert"
  ON author_journal FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM authors
      WHERE authors.id = author_journal.author_id
        AND authors.user_id = auth.uid()
    )
  );

CREATE POLICY "author_journal: owner update"
  ON author_journal FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM authors
      WHERE authors.id = author_journal.author_id
        AND authors.user_id = auth.uid()
    )
  );

CREATE POLICY "author_journal: owner delete"
  ON author_journal FOR DELETE
  USING (auth.uid() = user_id);

-- journal_entry_visibility
CREATE POLICY "journal_entry_visibility: owner select"
  ON journal_entry_visibility FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "journal_entry_visibility: owner insert"
  ON journal_entry_visibility FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "journal_entry_visibility: owner delete"
  ON journal_entry_visibility FOR DELETE
  USING (auth.uid() = user_id);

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

CREATE POLICY "media_attachments: owner select"
  ON media_attachments FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "media_attachments: owner insert"
  ON media_attachments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "media_attachments: owner update"
  ON media_attachments FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "media_attachments: owner delete"
  ON media_attachments FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "journal_entry_media: owner select"
  ON journal_entry_media FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM media_attachments
      WHERE media_attachments.id = journal_entry_media.media_attachment_id
        AND media_attachments.user_id = auth.uid()
    )
    AND user_owns_journal_entry(journal_entry_source, journal_entry_id, auth.uid())
  );

CREATE POLICY "journal_entry_media: owner insert"
  ON journal_entry_media FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM media_attachments
      WHERE media_attachments.id = journal_entry_media.media_attachment_id
        AND media_attachments.user_id = auth.uid()
    )
    AND user_owns_journal_entry(journal_entry_source, journal_entry_id, auth.uid())
  );

CREATE POLICY "journal_entry_media: owner update"
  ON journal_entry_media FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM media_attachments
      WHERE media_attachments.id = journal_entry_media.media_attachment_id
        AND media_attachments.user_id = auth.uid()
    )
    AND user_owns_journal_entry(journal_entry_source, journal_entry_id, auth.uid())
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM media_attachments
      WHERE media_attachments.id = journal_entry_media.media_attachment_id
        AND media_attachments.user_id = auth.uid()
    )
    AND user_owns_journal_entry(journal_entry_source, journal_entry_id, auth.uid())
  );

CREATE POLICY "journal_entry_media: owner delete"
  ON journal_entry_media FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM media_attachments
      WHERE media_attachments.id = journal_entry_media.media_attachment_id
        AND media_attachments.user_id = auth.uid()
    )
    AND user_owns_journal_entry(journal_entry_source, journal_entry_id, auth.uid())
  );

-- profiles
CREATE POLICY "profiles: owner select" ON profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles: owner insert" ON profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles: owner update" ON profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- user_settings
CREATE POLICY "user_settings: owner select" ON user_settings FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_settings: owner insert" ON user_settings FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_settings: owner update" ON user_settings FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_settings: owner delete" ON user_settings FOR DELETE USING (auth.uid() = user_id);

-- groups
CREATE POLICY "groups: member select" ON groups FOR SELECT USING (is_active_group_member(id, auth.uid()));
CREATE POLICY "groups: owner insert" ON groups FOR INSERT WITH CHECK (auth.uid() = created_by);
CREATE POLICY "groups: manager update" ON groups FOR UPDATE USING (can_manage_group(id, auth.uid())) WITH CHECK (can_manage_group(id, auth.uid()));
CREATE POLICY "groups: owner delete" ON groups FOR DELETE USING (is_group_owner(id, auth.uid()));

-- group_memberships
CREATE POLICY "group_memberships: member select" ON group_memberships
  FOR SELECT
  USING (is_active_group_member(group_id, auth.uid()));

CREATE POLICY "group_memberships: manager insert" ON group_memberships
  FOR INSERT
  WITH CHECK (
    (
      can_manage_group(group_id, auth.uid())
      AND EXISTS (
        SELECT 1
        FROM groups
        WHERE groups.id = group_memberships.group_id
          AND kind = 'group'
      )
    )
    OR (
      auth.uid() = user_id
      AND role = 'owner'
      AND status = 'active'
      AND is_group_creator(group_id, auth.uid())
    )
  );

CREATE POLICY "group_memberships: manager update" ON group_memberships
  FOR UPDATE
  USING (
    can_manage_group(group_id, auth.uid())
    AND EXISTS (
      SELECT 1
      FROM groups
      WHERE groups.id = group_memberships.group_id
        AND kind = 'group'
    )
  )
  WITH CHECK (
    can_manage_group(group_id, auth.uid())
    AND EXISTS (
      SELECT 1
      FROM groups
      WHERE groups.id = group_memberships.group_id
        AND kind = 'group'
    )
  );

CREATE POLICY "group_memberships: self delete" ON group_memberships
  FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "group_memberships: owner delete" ON group_memberships
  FOR DELETE
  USING (is_group_owner(group_id, auth.uid()));

CREATE OR REPLACE FUNCTION mark_group_read(group_uuid uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id uuid := auth.uid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in.';
  END IF;

  IF NOT is_active_group_member(group_uuid, current_user_id) THEN
    RAISE EXCEPTION 'You must be an active group member.';
  END IF;

  UPDATE group_memberships
  SET last_read_at = now()
  WHERE group_id = group_uuid
    AND user_id = current_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION mark_group_read(uuid) TO authenticated;

-- group_messages
CREATE POLICY "group_messages: member select"
  ON group_messages FOR SELECT
  USING (is_active_group_member(group_id, auth.uid()));

CREATE POLICY "group_messages: member insert"
  ON group_messages FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND deleted_at IS NULL
    AND edited_at IS NULL
    AND is_active_group_member(group_id, auth.uid())
  );

CREATE POLICY "group_messages: sender update"
  ON group_messages FOR UPDATE
  USING (
    auth.uid() = sender_id
    AND is_active_group_member(group_id, auth.uid())
  )
  WITH CHECK (
    auth.uid() = sender_id
    AND is_active_group_member(group_id, auth.uid())
  );

CREATE POLICY "group_messages: sender delete"
  ON group_messages FOR DELETE
  USING (
    auth.uid() = sender_id
    AND is_active_group_member(group_id, auth.uid())
  );

-- ── STORAGE ────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public)
VALUES ('journal-media', 'journal-media', false)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public;

DROP POLICY IF EXISTS journal_media_select_own ON storage.objects;
CREATE POLICY journal_media_select_own
  ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'journal-media'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS journal_media_insert_own ON storage.objects;
CREATE POLICY journal_media_insert_own
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'journal-media'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS journal_media_update_own ON storage.objects;
CREATE POLICY journal_media_update_own
  ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'journal-media'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'journal-media'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS journal_media_delete_own ON storage.objects;
CREATE POLICY journal_media_delete_own
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'journal-media'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

INSERT INTO storage.buckets (id, name, public)
VALUES ('author-photos', 'author-photos', true)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public;

DROP POLICY IF EXISTS author_photos_public_read ON storage.objects;
CREATE POLICY author_photos_public_read
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'author-photos');

DROP POLICY IF EXISTS author_photos_insert_own ON storage.objects;
CREATE POLICY author_photos_insert_own
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'author-photos'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS author_photos_update_own ON storage.objects;
CREATE POLICY author_photos_update_own
  ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'author-photos'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'author-photos'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS author_photos_delete_own ON storage.objects;
CREATE POLICY author_photos_delete_own
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'author-photos'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

INSERT INTO storage.buckets (id, name, public)
VALUES ('series-banners', 'series-banners', true)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public;

DROP POLICY IF EXISTS series_banners_public_read ON storage.objects;
CREATE POLICY series_banners_public_read
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'series-banners');

DROP POLICY IF EXISTS series_banners_insert_own ON storage.objects;
CREATE POLICY series_banners_insert_own
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'series-banners'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS series_banners_update_own ON storage.objects;
CREATE POLICY series_banners_update_own
  ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'series-banners'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'series-banners'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS series_banners_delete_own ON storage.objects;
CREATE POLICY series_banners_delete_own
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'series-banners'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

INSERT INTO storage.buckets (id, name, public)
VALUES ('profile-avatars', 'profile-avatars', true)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public;

DROP POLICY IF EXISTS profile_avatars_public_read ON storage.objects;
CREATE POLICY profile_avatars_public_read
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'profile-avatars');

DROP POLICY IF EXISTS profile_avatars_insert_own ON storage.objects;
CREATE POLICY profile_avatars_insert_own
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'profile-avatars'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS profile_avatars_update_own ON storage.objects;
CREATE POLICY profile_avatars_update_own
  ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'profile-avatars'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'profile-avatars'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

DROP POLICY IF EXISTS profile_avatars_delete_own ON storage.objects;
CREATE POLICY profile_avatars_delete_own
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'profile-avatars'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) = auth.uid()::text
  );

-- ── SHARED DISCOVER RECOMMENDATIONS ───────────────────────
CREATE TABLE IF NOT EXISTS recommendation_sets (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  generated_at timestamptz,
  expires_at timestamptz,
  strategy_version text,
  taste_fingerprint text,
  refresh_started_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE recommendation_sets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS recommendation_sets_select_own ON recommendation_sets;
CREATE POLICY recommendation_sets_select_own
  ON recommendation_sets FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
REVOKE ALL ON recommendation_sets FROM anon, authenticated;
GRANT SELECT ON recommendation_sets TO authenticated;
GRANT ALL ON recommendation_sets TO service_role;

CREATE TABLE IF NOT EXISTS public.recommendation_feedback (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  candidate_key text NOT NULL,
  title text NOT NULL,
  authors jsonb NOT NULL DEFAULT '[]'::jsonb,
  genres jsonb NOT NULL DEFAULT '[]'::jsonb,
  item jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, candidate_key)
);

-- Exact recommendation removals are neutral: they do not change taste ranking.
CREATE TABLE IF NOT EXISTS public.recommendation_dismissals (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  candidate_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, candidate_key)
);
ALTER TABLE public.recommendation_dismissals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recommendation_dismissals FROM anon, authenticated;
GRANT ALL ON public.recommendation_dismissals TO service_role;
ALTER TABLE public.recommendation_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recommendation_feedback FROM anon, authenticated;
GRANT ALL ON public.recommendation_feedback TO service_role;

CREATE TABLE IF NOT EXISTS public.recommendation_history (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  candidate_key text NOT NULL,
  item jsonb NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, candidate_key)
);
ALTER TABLE public.recommendation_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recommendation_history FROM anon, authenticated;
GRANT ALL ON public.recommendation_history TO service_role;

CREATE OR REPLACE FUNCTION claim_recommendation_refresh(
  p_user_id uuid,
  p_force boolean,
  p_taste_fingerprint text,
  p_strategy_version text,
  p_now timestamptz DEFAULT now(),
  p_lease_seconds integer DEFAULT 90,
  p_cooldown_seconds integer DEFAULT 900
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE did_claim boolean;
BEGIN
  INSERT INTO recommendation_sets (
    user_id, items, strategy_version, taste_fingerprint, refresh_started_at, updated_at
  ) VALUES (
    p_user_id, '[]'::jsonb, p_strategy_version, p_taste_fingerprint, p_now, p_now
  )
  ON CONFLICT (user_id) DO UPDATE SET refresh_started_at = p_now, updated_at = p_now
  WHERE (recommendation_sets.refresh_started_at IS NULL
         OR recommendation_sets.refresh_started_at < p_now - make_interval(secs => p_lease_seconds))
    AND (p_force OR recommendation_sets.generated_at IS NULL
         OR recommendation_sets.expires_at <= p_now
         OR recommendation_sets.strategy_version IS DISTINCT FROM p_strategy_version
         OR recommendation_sets.taste_fingerprint IS DISTINCT FROM p_taste_fingerprint)
    AND (NOT p_force OR recommendation_sets.generated_at IS NULL
         OR recommendation_sets.generated_at < p_now - make_interval(secs => p_cooldown_seconds));
  did_claim := FOUND;
  RETURN did_claim;
END;
$$;
REVOKE ALL ON FUNCTION claim_recommendation_refresh(uuid, boolean, text, text, timestamptz, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION claim_recommendation_refresh(uuid, boolean, text, text, timestamptz, integer, integer) TO service_role;

-- ── SERIES VOLUME REJECTIONS ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.series_volume_rejections (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  series_id uuid NOT NULL REFERENCES public.series(id) ON DELETE CASCADE,
  candidate_key text NOT NULL,
  title text NOT NULL,
  source text NOT NULL CHECK (source IN ('google_books', 'open_library')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, series_id, candidate_key)
);

ALTER TABLE public.series_volume_rejections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS series_volume_rejections_select_own ON public.series_volume_rejections;
CREATE POLICY series_volume_rejections_select_own
  ON public.series_volume_rejections FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
DROP POLICY IF EXISTS series_volume_rejections_insert_own ON public.series_volume_rejections;
CREATE POLICY series_volume_rejections_insert_own
  ON public.series_volume_rejections FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.series
      WHERE series.id = series_id AND series.user_id = auth.uid()
    )
  );
REVOKE ALL ON public.series_volume_rejections FROM anon, authenticated;
GRANT SELECT, INSERT ON public.series_volume_rejections TO authenticated;

-- Keep series visibility and pause state consistent for every writer (UI and API).
CREATE OR REPLACE FUNCTION public.sync_book_wishlist_state()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'Wishlist' AND TG_OP = 'UPDATE' AND OLD.status <> 'Wishlist' THEN
    UPDATE public.book_pause_periods SET resumed_at = now()
    WHERE book_id = NEW.id AND user_id = NEW.user_id AND resumed_at IS NULL;
  END IF;
  IF NEW.series_id IS NOT NULL AND NEW.status <> 'Wishlist' THEN
    UPDATE public.series SET is_wishlist_only = false
    WHERE id = NEW.series_id AND user_id = NEW.user_id AND is_wishlist_only;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS sync_book_wishlist_state ON public.books;
CREATE TRIGGER sync_book_wishlist_state AFTER INSERT OR UPDATE OF status, series_id ON public.books
FOR EACH ROW EXECUTE FUNCTION public.sync_book_wishlist_state();

CREATE OR REPLACE FUNCTION public.cleanup_empty_wishlist_series()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.series_id IS NOT DISTINCT FROM NEW.series_id THEN
    RETURN NEW;
  END IF;
  IF OLD.series_id IS NOT NULL THEN
    DELETE FROM public.series WHERE id = OLD.series_id AND user_id = OLD.user_id
      AND is_wishlist_only AND NOT EXISTS (SELECT 1 FROM public.books WHERE series_id = OLD.series_id);
  END IF;
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS cleanup_empty_wishlist_series ON public.books;
CREATE TRIGGER cleanup_empty_wishlist_series AFTER DELETE OR UPDATE OF series_id ON public.books
FOR EACH ROW EXECUTE FUNCTION public.cleanup_empty_wishlist_series();

-- Preserve existing logs, but do not allow new reading sessions on unacquired books.
CREATE OR REPLACE FUNCTION public.reject_wishlist_reading_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE book_status text; book_owner uuid;
BEGIN
  SELECT status, user_id INTO book_status, book_owner FROM public.books WHERE id = NEW.book_id FOR SHARE;
  IF book_owner IS DISTINCT FROM NEW.user_id THEN
    RAISE EXCEPTION 'Book not found for this user.';
  END IF;
  IF book_status = 'Wishlist' THEN
    RAISE EXCEPTION 'Add this book to your library before logging reading.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS reject_wishlist_reading_log ON public.reading_logs;
CREATE TRIGGER reject_wishlist_reading_log BEFORE INSERT ON public.reading_logs
FOR EACH ROW EXECUTE FUNCTION public.reject_wishlist_reading_log();
REVOKE ALL ON FUNCTION public.sync_book_wishlist_state() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cleanup_empty_wishlist_series() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reject_wishlist_reading_log() FROM PUBLIC;

-- Atomically delete a user's series, optionally deleting all linked books.
CREATE OR REPLACE FUNCTION public.delete_series(
  series_uuid uuid,
  delete_linked_books boolean DEFAULT false
)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE owner_id uuid := auth.uid();
BEGIN
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in.';
  END IF;
  -- Lock the parent to prevent concurrent placement changes during deletion.
  PERFORM 1 FROM public.series WHERE id = series_uuid AND user_id = owner_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Series not found for this user.';
  END IF;
  IF delete_linked_books THEN
    -- Includes wishlist books; existing foreign keys cascade journals/logs/links.
    DELETE FROM public.books WHERE series_id = series_uuid AND user_id = owner_id;
  ELSE
    UPDATE public.books SET series_id = NULL WHERE series_id = series_uuid AND user_id = owner_id;
  END IF;
  DELETE FROM public.series WHERE id = series_uuid AND user_id = owner_id;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_series(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_series(uuid, boolean) TO authenticated;

-- ── WRAP-UP SNAPSHOTS ─────────────────────────────────────
-- Snapshots are private and immutable through the app. Only the backend creates them.
CREATE TABLE public.wrap_up_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  period_type text NOT NULL CHECK (period_type IN ('monthly', 'yearly')),
  period_key text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL CHECK (end_date > start_date),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL CHECK (end_at > start_at),
  timezone text NOT NULL,
  timezone_fallback boolean NOT NULL,
  payload_version integer NOT NULL CHECK (payload_version > 0),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  is_historical boolean NOT NULL,
  source_as_of timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, period_type, period_key),
  CHECK ((period_type = 'monthly' AND period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
    OR (period_type = 'yearly' AND period_key ~ '^[0-9]{4}$'))
);
ALTER TABLE public.wrap_up_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wrap_up_reports FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.wrap_up_reports TO authenticated;
GRANT SELECT, INSERT ON public.wrap_up_reports TO service_role;
CREATE POLICY "wrap_up_reports: owner select" ON public.wrap_up_reports
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Private custom collections
CREATE TABLE public.collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (name = regexp_replace(name, '^\s+|\s+$', '', 'g') AND char_length(name) BETWEEN 1 AND 80),
  description text CHECK (char_length(description) <= 500)
);

CREATE UNIQUE INDEX collections_owner_name_idx ON public.collections (user_id, lower(name));

CREATE TABLE public.collection_books (
  collection_id uuid NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  PRIMARY KEY (collection_id, book_id)
);

CREATE INDEX collection_books_book_id_idx ON public.collection_books (book_id);

ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_books ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.collections, public.collection_books FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.collections TO authenticated;
GRANT UPDATE (name, description) ON public.collections TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.collection_books TO authenticated;

CREATE POLICY collections_owner ON public.collections
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY collection_books_owner ON public.collection_books
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.collections c WHERE c.id = collection_books.collection_id AND c.user_id = (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = collection_books.book_id AND b.user_id = (SELECT auth.uid()))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.collections c WHERE c.id = collection_books.collection_id AND c.user_id = (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.books b WHERE b.id = collection_books.book_id AND b.user_id = (SELECT auth.uid()))
  );

-- Custom collection book order
ALTER TABLE public.collection_books
  ADD COLUMN position integer CHECK (position > 0),
  ADD COLUMN added_at timestamptz NOT NULL DEFAULT now();

GRANT UPDATE (position) ON public.collection_books TO authenticated;

-- Apply membership changes and the draft order in one transaction under the caller's RLS policies.
CREATE FUNCTION public.save_collection_books(
  target_collection uuid, ordered_books uuid[], added_books uuid[], removed_books uuid[]
) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.collections WHERE id = target_collection FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Collection unavailable' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.collection_books
  WHERE collection_id = target_collection AND book_id = ANY(removed_books);

  INSERT INTO public.collection_books (collection_id, book_id)
  SELECT target_collection, id FROM unnest(added_books) AS ids(id)
  ON CONFLICT (collection_id, book_id) DO NOTHING;

  UPDATE public.collection_books AS membership
  SET position = ordered.position
  FROM unnest(ordered_books) WITH ORDINALITY AS ordered(book_id, position)
  WHERE membership.collection_id = target_collection AND membership.book_id = ordered.book_id
    AND membership.position IS DISTINCT FROM ordered.position;
END;
$$;

REVOKE ALL ON FUNCTION public.save_collection_books(uuid, uuid[], uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_collection_books(uuid, uuid[], uuid[], uuid[]) TO authenticated;

CREATE TABLE public.collection_series (
  collection_id uuid NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  series_id uuid NOT NULL REFERENCES public.series(id) ON DELETE CASCADE,
  PRIMARY KEY (collection_id, series_id)
);

CREATE INDEX collection_series_series_id_idx ON public.collection_series (series_id);

ALTER TABLE public.collection_series ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.collection_series FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.collection_series TO authenticated;

CREATE POLICY collection_series_owner ON public.collection_series
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.collections c WHERE c.id = collection_series.collection_id AND c.user_id = (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.series s WHERE s.id = collection_series.series_id AND s.user_id = (SELECT auth.uid()))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.collections c WHERE c.id = collection_series.collection_id AND c.user_id = (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.series s WHERE s.id = collection_series.series_id AND s.user_id = (SELECT auth.uid()))
  );

-- Reuse the book save and its collection lock so both kinds of membership commit together.
CREATE FUNCTION public.save_collection_contents(
  target_collection uuid, ordered_books uuid[], added_books uuid[], removed_books uuid[],
  added_series uuid[], removed_series uuid[]
) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.save_collection_books(target_collection, ordered_books, added_books, removed_books);

  DELETE FROM public.collection_series
  WHERE collection_id = target_collection AND series_id = ANY(removed_series);

  INSERT INTO public.collection_series (collection_id, series_id)
  SELECT target_collection, id FROM unnest(added_series) AS ids(id)
  ON CONFLICT (collection_id, series_id) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.save_collection_contents(uuid, uuid[], uuid[], uuid[], uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_collection_contents(uuid, uuid[], uuid[], uuid[], uuid[], uuid[]) TO authenticated;

ALTER TABLE public.collection_series
  ADD COLUMN position integer CHECK (position > 0);

GRANT UPDATE (position) ON public.collection_series TO authenticated;

CREATE FUNCTION public.save_ordered_collection_contents(
  target_collection uuid, ordered_items jsonb, added_books uuid[], removed_books uuid[],
  added_series uuid[], removed_series uuid[]
) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  -- Apply membership changes under the existing collection lock, then assign a shared order.
  PERFORM public.save_collection_contents(target_collection, ARRAY[]::uuid[], added_books, removed_books, added_series, removed_series);

  UPDATE public.collection_books AS membership
  SET position = ordered.position
  FROM jsonb_array_elements(ordered_items) WITH ORDINALITY AS ordered(item, position)
  WHERE membership.collection_id = target_collection AND ordered.item->>'kind' = 'book'
    AND membership.book_id = (ordered.item->>'id')::uuid AND membership.position IS DISTINCT FROM ordered.position;

  UPDATE public.collection_series AS membership
  SET position = ordered.position
  FROM jsonb_array_elements(ordered_items) WITH ORDINALITY AS ordered(item, position)
  WHERE membership.collection_id = target_collection AND ordered.item->>'kind' = 'series'
    AND membership.series_id = (ordered.item->>'id')::uuid AND membership.position IS DISTINCT FROM ordered.position;
END;
$$;

REVOKE ALL ON FUNCTION public.save_ordered_collection_contents(uuid, jsonb, uuid[], uuid[], uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_ordered_collection_contents(uuid, jsonb, uuid[], uuid[], uuid[], uuid[]) TO authenticated;

-- Daily progress updates and explicit reading sessions
ALTER TABLE public.reading_logs
  ADD COLUMN kind text NOT NULL DEFAULT 'legacy',
  ADD COLUMN starting_page integer,
  ADD COLUMN local_day date,
  ADD COLUMN time_zone text,
  ADD COLUMN window_started_at timestamptz,
  ADD COLUMN session_started_at timestamptz,
  ADD CONSTRAINT reading_logs_activity_check CHECK (
    (kind = 'legacy' AND (starting_page IS NULL OR starting_page >= 0) AND local_day IS NULL AND time_zone IS NULL
      AND window_started_at IS NULL AND session_started_at IS NULL)
    OR (
      starting_page IS NOT NULL AND starting_page >= 0 AND current_page > starting_page
      AND local_day IS NOT NULL AND time_zone IS NOT NULL
      AND (
        (kind = 'progress_update' AND window_started_at IS NOT NULL
          AND window_started_at <= logged_at AND session_started_at IS NULL)
        OR (kind = 'session' AND window_started_at IS NULL AND session_started_at IS NOT NULL
          AND session_started_at < logged_at AND reading_time_minutes IS NOT NULL
          AND reading_time_minutes > 0
          AND extract(epoch FROM logged_at - session_started_at) = reading_time_minutes * 60::bigint)
      )
    )
  );

CREATE INDEX reading_logs_activity_day_idx
  ON public.reading_logs (book_id, user_id, local_day, logged_at, id) WHERE kind <> 'legacy';

-- Keep the log's owner and the linked book's owner in agreement for direct writes.
DROP POLICY "reading_logs: owner insert" ON public.reading_logs;
DROP POLICY "reading_logs: owner update" ON public.reading_logs;
CREATE POLICY "reading_logs: owner insert" ON public.reading_logs FOR INSERT WITH CHECK (
  auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.books WHERE id = book_id AND user_id = auth.uid())
);
CREATE POLICY "reading_logs: owner update" ON public.reading_logs FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.books WHERE id = book_id AND user_id = auth.uid())
  );

CREATE FUNCTION public.save_reading_activity(
  target_book uuid, log_id uuid, activity_kind text, expected_page integer, target_page integer,
  minutes integer, activity_at timestamptz, session_start timestamptz, reader_zone text
) RETURNS public.reading_logs
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  owner_id uuid := auth.uid();
  book public.books%ROWTYPE;
  entry public.reading_logs%ROWTYPE;
  following_update public.reading_logs%ROWTYPE;
  now_at timestamptz;
  end_at timestamptz;
  day_key date;
  midnight_at timestamptz;
  previous_update_at timestamptz;
  duration_minutes integer;
  base_page integer;
BEGIN
  SELECT * INTO book FROM public.books
  WHERE id = target_book AND user_id = owner_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book unavailable.' USING ERRCODE = 'P0002';
  END IF;

  -- Check for a committed retry before validating against the now-updated book.
  SELECT * INTO entry FROM public.reading_logs
  WHERE id = log_id AND book_id = target_book AND user_id = owner_id;
  IF FOUND THEN
    RETURN entry;
  END IF;

  base_page := coalesce(book.current_page, 0);
  IF base_page IS DISTINCT FROM expected_page OR book.status <> 'Reading' THEN
    RAISE EXCEPTION 'The book changed. Review its current position before saving.' USING ERRCODE = 'PT409';
  END IF;
  IF book.total_pages IS NULL THEN
    RAISE EXCEPTION 'Set the total pages to track progress.' USING ERRCODE = '22023';
  END IF;
  IF log_id IS NULL OR target_page IS NULL OR target_page <= base_page OR target_page > book.total_pages THEN
    RAISE EXCEPTION 'Choose a page within the remaining pages of the book.' USING ERRCODE = '22023';
  END IF;
  IF reader_zone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = reader_zone) THEN
    RAISE EXCEPTION 'Choose a valid local time zone.' USING ERRCODE = '22023';
  END IF;

  now_at := clock_timestamp();
  end_at := coalesce(activity_at, now_at);
  day_key := (end_at AT TIME ZONE reader_zone)::date;
  IF NOT isfinite(end_at) OR end_at > now_at THEN
    RAISE EXCEPTION 'Choose an end time at or before now.' USING ERRCODE = '22023';
  END IF;

  IF activity_kind = 'progress_update' THEN
    IF session_start IS NOT NULL OR minutes < 0 THEN
      RAISE EXCEPTION 'Choose a valid reading duration.' USING ERRCODE = '22023';
    END IF;
    duration_minutes := minutes;
    -- A time zone can repeat midnight. The last second of yesterday finds the first occurrence.
    midnight_at := least(day_key::timestamp AT TIME ZONE reader_zone,
      ((day_key::timestamp - interval '1 second') AT TIME ZONE reader_zone) + interval '1 second');

    SELECT logged_at INTO previous_update_at FROM public.reading_logs
    WHERE book_id = target_book AND user_id = owner_id AND kind = 'progress_update'
      AND local_day = day_key AND (logged_at, id) < (end_at, log_id)
    ORDER BY logged_at DESC, id DESC LIMIT 1;
  ELSIF activity_kind = 'session' THEN
    IF activity_at IS NULL OR session_start IS NULL OR NOT isfinite(session_start)
      OR session_start >= end_at OR day_key <> (now_at AT TIME ZONE reader_zone)::date
      OR (session_start AT TIME ZONE reader_zone)::date <> day_key
      OR mod(extract(epoch FROM end_at - session_start), 60) <> 0 THEN
      RAISE EXCEPTION 'Choose a start before the end, with both times today.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.reading_logs
      WHERE book_id = target_book AND user_id = owner_id AND kind = 'session'
        AND logged_at > session_start AND session_started_at < end_at
    ) THEN
      RAISE EXCEPTION 'These times overlap a session already logged for this book.' USING ERRCODE = '22023';
    END IF;
    duration_minutes := (extract(epoch FROM end_at - session_start) / 60)::integer;
  ELSE
    RAISE EXCEPTION 'Choose a valid reading action.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.reading_logs (
    id, user_id, book_id, current_page, reading_time_minutes, logged_at, kind,
    starting_page, local_day, time_zone, window_started_at, session_started_at
  ) VALUES (
    log_id, owner_id, target_book, target_page, duration_minutes, end_at, activity_kind,
    base_page, day_key, reader_zone,
    CASE WHEN activity_kind = 'progress_update' THEN least(end_at, greatest(midnight_at, previous_update_at)) END,
    session_start
  ) RETURNING * INTO entry;

  IF activity_kind = 'progress_update' THEN
    SELECT * INTO following_update FROM public.reading_logs
    WHERE book_id = target_book AND user_id = owner_id AND kind = 'progress_update'
      AND local_day = day_key AND (logged_at, id) > (end_at, log_id)
    ORDER BY logged_at, id LIMIT 1;

    IF FOUND THEN
      UPDATE public.reading_logs
      SET window_started_at = greatest(end_at, following_update.window_started_at)
      WHERE id = following_update.id AND book_id = target_book AND user_id = owner_id;
    END IF;
  END IF;

  UPDATE public.books SET
    current_page = target_page,
    status = CASE WHEN target_page = total_pages THEN 'Finished' ELSE status END,
    date_finished = CASE WHEN target_page = total_pages
      THEN coalesce(date_finished, (now_at AT TIME ZONE reader_zone)::date) ELSE date_finished END
  WHERE id = target_book AND user_id = owner_id;

  RETURN entry;
END;
$$;

REVOKE ALL ON FUNCTION public.save_reading_activity(uuid, uuid, text, integer, integer, integer, timestamptz, timestamptz, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_reading_activity(uuid, uuid, text, integer, integer, integer, timestamptz, timestamptz, text)
  TO authenticated;

-- The service endpoint keeps its legacy contract and takes the same book lock.
CREATE FUNCTION public.save_legacy_reading_log(
  owner_id uuid, target_book uuid, requested_page integer, minutes integer,
  activity_at timestamptz, today date
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  book public.books%ROWTYPE;
  entry public.reading_logs%ROWTYPE;
  final_page integer;
  reached_end boolean;
BEGIN
  SELECT * INTO book FROM public.books
  WHERE id = target_book AND user_id = owner_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book not found.' USING ERRCODE = 'P0002';
  END IF;
  IF book.status = 'Wishlist' THEN
    RAISE EXCEPTION 'Add this book to your library before logging reading.' USING ERRCODE = '22023';
  END IF;

  -- Once a book has app activity, keep future legacy page deltas compatible with its stored baselines.
  INSERT INTO public.reading_logs (book_id, user_id, current_page, reading_time_minutes, logged_at, starting_page)
  VALUES (target_book, owner_id, requested_page, minutes, coalesce(activity_at, clock_timestamp()),
    CASE WHEN EXISTS (
      SELECT 1 FROM public.reading_logs
      WHERE book_id = target_book AND user_id = owner_id AND kind <> 'legacy'
    ) THEN coalesce(book.current_page, 0) END)
  RETURNING * INTO entry;

  IF book.status = 'Paused' THEN
    UPDATE public.book_pause_periods SET resumed_at = clock_timestamp()
    WHERE book_id = target_book AND user_id = owner_id AND resumed_at IS NULL;
  END IF;

  final_page := greatest(coalesce(book.current_page, 0), requested_page);
  reached_end := book.total_pages IS NOT NULL AND book.total_pages > 0 AND final_page >= book.total_pages;
  UPDATE public.books SET
    current_page = final_page,
    status = CASE WHEN reached_end THEN 'Finished' WHEN status <> 'Finished' THEN 'Reading' ELSE status END,
    date_started = CASE WHEN status NOT IN ('Reading', 'Finished') THEN coalesce(date_started, today) ELSE date_started END,
    date_finished = CASE WHEN reached_end THEN coalesce(date_finished, today) ELSE date_finished END
  WHERE id = target_book AND user_id = owner_id RETURNING * INTO book;

  RETURN jsonb_build_object(
    'log', jsonb_build_object('id', entry.id, 'current_page', entry.current_page,
      'reading_time_minutes', entry.reading_time_minutes, 'logged_at', entry.logged_at),
    'book', jsonb_build_object('id', book.id, 'status', book.status,
      'current_page', book.current_page, 'total_pages', book.total_pages)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_legacy_reading_log(uuid, uuid, integer, integer, timestamptz, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_legacy_reading_log(uuid, uuid, integer, integer, timestamptz, date) TO service_role;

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

REVOKE ALL ON FUNCTION public.journal_tag_key(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_journal_tag_members(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.manage_journal_tag(text, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.journal_tag_key(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_journal_tag_members(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_journal_tag(text, text, jsonb, jsonb) TO authenticated;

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

REVOKE ALL ON FUNCTION public.list_journal_tag_entries(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.manage_journal_tag_entries(text, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_journal_tag_entries(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.manage_journal_tag_entries(text, text, jsonb, jsonb) TO authenticated;

-- ── STANDALONE JOURNAL AND TARGET CHANGES ───────────────────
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

-- ── READING GOALS & PLANS ──────────────────────────────────────

CREATE TABLE public.reading_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  period text NOT NULL CHECK (period IN ('month', 'year', 'custom')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  minimum_books integer NOT NULL CHECK (minimum_books > 0),
  stretch_books integer CHECK (stretch_books > minimum_books),
  CONSTRAINT reading_goals_dates_valid CHECK (
    start_date >= DATE '0001-01-01' AND end_date <= DATE '9999-12-31' AND end_date >= start_date
    AND CASE period
      WHEN 'month' THEN extract(day FROM start_date) = 1
        AND end_date = (start_date + interval '1 month')::date - 1
      WHEN 'year' THEN extract(day FROM start_date) = 1 AND extract(month FROM start_date) = 1
        AND end_date = (start_date + interval '1 year')::date - 1
      WHEN 'custom' THEN end_date - start_date >= 28
      ELSE false
    END
  )
);

CREATE TABLE public.reading_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id uuid REFERENCES public.books(id) ON DELETE CASCADE,
  series_id uuid REFERENCES public.series(id) ON DELETE CASCADE,
  volume_ids uuid[],
  start_date date NOT NULL,
  deadline date,
  target_start_date date,
  target_unit text,
  target_value integer,
  reader_zone text NOT NULL,
  CONSTRAINT reading_plans_dates_valid CHECK (
    (deadline IS NOT NULL AND target_start_date IS NULL AND deadline BETWEEN start_date AND DATE '9999-12-31')
    OR (deadline IS NULL AND target_start_date IS NOT NULL AND target_start_date BETWEEN start_date AND DATE '9999-12-31')
  ),
  CONSTRAINT reading_plans_selection_valid CHECK (
    (book_id IS NOT NULL AND series_id IS NULL AND volume_ids IS NULL)
    OR (book_id IS NULL AND series_id IS NOT NULL AND volume_ids IS NOT NULL
      AND cardinality(volume_ids) > 0 AND array_ndims(volume_ids) = 1 AND array_lower(volume_ids, 1) = 1)
  ),
  CONSTRAINT reading_plans_target_valid CHECK (
    (target_unit IS NULL AND target_value IS NULL)
    OR (book_id IS NOT NULL AND deadline IS NOT NULL AND target_unit IS NOT NULL
      AND target_value IS NOT NULL AND target_value > 0
      AND (target_unit = 'page' OR (target_unit = 'percentage' AND target_value <= 100)))
  )
);

CREATE INDEX reading_goals_user_id_idx ON public.reading_goals (user_id);
CREATE INDEX reading_plans_user_id_idx ON public.reading_plans (user_id);
CREATE INDEX reading_plans_book_id_idx ON public.reading_plans (book_id);
CREATE INDEX reading_plans_series_id_idx ON public.reading_plans (series_id);

ALTER TABLE public.reading_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_plans ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.reading_goals, public.reading_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.reading_goals, public.reading_plans TO authenticated;
GRANT INSERT (period, start_date, end_date, minimum_books, stretch_books),
  UPDATE (period, start_date, end_date, minimum_books, stretch_books)
  ON public.reading_goals TO authenticated;
GRANT INSERT (book_id, series_id, volume_ids, deadline, target_start_date, reader_zone, target_unit, target_value),
  UPDATE (deadline, target_start_date, volume_ids, reader_zone, target_unit, target_value)
  ON public.reading_plans TO authenticated;

CREATE POLICY reading_goals_owner ON public.reading_goals FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY reading_plans_owner ON public.reading_plans FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.validate_reading_plan_dates() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  reader_today date;
  target_date date := coalesce(NEW.deadline, NEW.target_start_date);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = NEW.reader_zone) THEN
    RAISE EXCEPTION 'Choose a valid time zone.' USING ERRCODE = '23514';
  END IF;
  reader_today := (statement_timestamp() AT TIME ZONE NEW.reader_zone)::date;
  IF TG_OP = 'INSERT' THEN
    NEW.start_date := reader_today;
  ELSIF (NEW.deadline IS NULL) <> (OLD.deadline IS NULL) THEN
    RAISE EXCEPTION 'A saved plan keeps its original type.' USING ERRCODE = '23514';
  END IF;
  IF (TG_OP = 'INSERT' OR target_date IS DISTINCT FROM coalesce(OLD.deadline, OLD.target_start_date))
    AND (NOT isfinite(target_date) OR target_date < reader_today) THEN
    RAISE EXCEPTION 'Choose a date of today or later.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.validate_reading_plan_selection() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  eligible_books integer;
  selected_ids uuid[] := coalesce(NEW.volume_ids, ARRAY[NEW.book_id]);
  is_start_plan boolean := NEW.target_start_date IS NOT NULL;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.volume_ids IS NOT DISTINCT FROM OLD.volume_ids THEN
      RETURN NEW;
    END IF;
    IF coalesce(cardinality(NEW.volume_ids), 0) = 0
      OR (SELECT count(DISTINCT id) FROM unnest(NEW.volume_ids) AS selected(id)) <> cardinality(NEW.volume_ids) THEN
      RAISE EXCEPTION 'Choose one or more distinct volumes from this series.' USING ERRCODE = '23514';
    END IF;
    -- Retain existing slots even if a volume is now finished, moved, or deleted.
    -- Only newly selected volumes need to qualify.
    SELECT ARRAY(SELECT id FROM unnest(NEW.volume_ids) AS selected(id) WHERE id <> ALL(OLD.volume_ids))
    INTO selected_ids;
  END IF;

  IF NEW.series_id IS NOT NULL THEN
    PERFORM 1 FROM public.series WHERE id = NEW.series_id AND user_id = NEW.user_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose a series from your library.' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT count(*) INTO eligible_books FROM (
    SELECT id FROM public.books
    WHERE id = ANY(selected_ids) AND user_id = NEW.user_id AND status NOT IN ('Wishlist', 'Finished')
      AND (NEW.series_id IS NULL OR series_id = NEW.series_id)
      AND (NOT is_start_plan OR (status IN ('To Read', 'Up Next') AND date_started IS NULL AND coalesce(current_page, 0) = 0))
    ORDER BY id FOR SHARE
  ) AS eligible;

  -- Duplicates and null IDs on insert also produce fewer eligible books than array slots.
  IF eligible_books <> cardinality(selected_ids) THEN
    IF is_start_plan THEN
      RAISE EXCEPTION 'Choose library books you haven’t started yet.' USING ERRCODE = '23514';
    ELSIF NEW.series_id IS NULL THEN
      RAISE EXCEPTION 'Choose an unfinished book from your library.' USING ERRCODE = '23514';
    ELSE
      RAISE EXCEPTION 'Choose one or more distinct unfinished volumes from this series.' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_reading_plan_dates(), public.validate_reading_plan_selection()
  FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reading_plans_validate_dates
  BEFORE INSERT OR UPDATE OF deadline, target_start_date, reader_zone ON public.reading_plans
  FOR EACH ROW EXECUTE FUNCTION public.validate_reading_plan_dates();
CREATE TRIGGER reading_plans_validate_selection
  BEFORE INSERT OR UPDATE OF volume_ids ON public.reading_plans
  FOR EACH ROW EXECUTE FUNCTION public.validate_reading_plan_selection();

CREATE FUNCTION public.validate_reading_plan_target() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  book_total integer;
  book_page integer;
  target_page bigint;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.target_unit IS NULL) <> (OLD.target_unit IS NULL) THEN
      RAISE EXCEPTION 'A saved plan keeps its original type.' USING ERRCODE = '23514';
    END IF;
    IF NEW.target_unit IS NOT DISTINCT FROM OLD.target_unit
      AND NEW.target_value IS NOT DISTINCT FROM OLD.target_value THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Leave malformed targets to the table constraint.
  IF NEW.target_unit IS NULL OR NEW.target_value IS NULL OR NEW.target_value < 1
    OR NEW.target_unit NOT IN ('page', 'percentage')
    OR (NEW.target_unit = 'percentage' AND NEW.target_value > 100)
    OR NEW.book_id IS NULL OR NEW.deadline IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT total_pages, coalesce(current_page, 0) INTO book_total, book_page
  FROM public.books WHERE id = NEW.book_id AND user_id = NEW.user_id AND status <> 'Wishlist' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose a book from your library.' USING ERRCODE = '23514';
  END IF;
  IF book_total IS NULL OR book_total <= 0 THEN
    RAISE EXCEPTION 'Add a total page count for this book first.' USING ERRCODE = '23514';
  END IF;

  target_page := CASE WHEN NEW.target_unit = 'percentage'
    THEN (book_total::bigint * NEW.target_value + 99) / 100
    ELSE NEW.target_value END;
  IF target_page > book_total THEN
    RAISE EXCEPTION 'Choose a target within the book’s total pages.' USING ERRCODE = '23514';
  END IF;
  IF target_page <= book_page THEN
    RAISE EXCEPTION 'Choose a target ahead of your current page.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_reading_plan_target() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reading_plans_validate_target
  BEFORE INSERT OR UPDATE OF target_unit, target_value ON public.reading_plans
  FOR EACH ROW EXECUTE FUNCTION public.validate_reading_plan_target();
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS favorite_author_id uuid REFERENCES public.authors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS favorite_series_id uuid REFERENCES public.series(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS favorite_genre_id uuid REFERENCES public.genres(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS favorite_book_id uuid REFERENCES public.books(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.validate_profile_favorite_stats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.favorite_author_id IS NOT NULL AND
    (TG_OP = 'INSERT' OR NEW.favorite_author_id IS DISTINCT FROM OLD.favorite_author_id) AND NOT EXISTS (
      SELECT 1 FROM public.authors WHERE id = NEW.favorite_author_id AND user_id = NEW.id
    ) THEN
    RAISE EXCEPTION 'Choose a favorite author from your library.' USING ERRCODE = '23514';
  END IF;

  IF NEW.favorite_series_id IS NOT NULL AND
    (TG_OP = 'INSERT' OR NEW.favorite_series_id IS DISTINCT FROM OLD.favorite_series_id) AND NOT EXISTS (
      SELECT 1 FROM public.series WHERE id = NEW.favorite_series_id AND user_id = NEW.id AND NOT is_wishlist_only
    ) THEN
    RAISE EXCEPTION 'Choose a favorite series from your library.' USING ERRCODE = '23514';
  END IF;

  IF NEW.favorite_genre_id IS NOT NULL AND
    (TG_OP = 'INSERT' OR NEW.favorite_genre_id IS DISTINCT FROM OLD.favorite_genre_id) AND NOT EXISTS (
      SELECT 1 FROM public.genres WHERE id = NEW.favorite_genre_id AND (is_system OR user_id = NEW.id)
    ) THEN
    RAISE EXCEPTION 'Choose a genre available to your account.' USING ERRCODE = '23514';
  END IF;

  IF NEW.favorite_book_id IS NOT NULL AND
    (TG_OP = 'INSERT' OR NEW.favorite_book_id IS DISTINCT FROM OLD.favorite_book_id) AND NOT EXISTS (
      SELECT 1 FROM public.books WHERE id = NEW.favorite_book_id AND user_id = NEW.id AND status <> 'Wishlist'
    ) THEN
    RAISE EXCEPTION 'Choose a favorite book from your library.' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_profile_favorite_stats() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS validate_profile_favorite_stats ON public.profiles;
CREATE TRIGGER validate_profile_favorite_stats
  BEFORE INSERT OR UPDATE OF favorite_author_id, favorite_series_id, favorite_genre_id, favorite_book_id
  ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.validate_profile_favorite_stats();

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS favorite_author_name text CHECK (char_length(btrim(favorite_author_name)) BETWEEN 1 AND 200),
  ADD COLUMN IF NOT EXISTS favorite_series_name text CHECK (char_length(btrim(favorite_series_name)) BETWEEN 1 AND 200),
  ADD COLUMN IF NOT EXISTS favorite_genre_name text CHECK (char_length(btrim(favorite_genre_name)) BETWEEN 1 AND 200),
  ADD COLUMN IF NOT EXISTS favorite_book_name text CHECK (char_length(btrim(favorite_book_name)) BETWEEN 1 AND 200);

DROP FUNCTION IF EXISTS public.get_public_favorite_stats(uuid);

-- Expose selected labels, bylines, and artwork, but no links to the owner's private records.
CREATE FUNCTION public.get_public_favorite_stats(profile_id uuid)
RETURNS TABLE (
  author text, series text, genre text, book text,
  author_photo_url text, series_cover_url text, book_cover_url text,
  book_authors text[], series_authors text[], series_book_cover_urls text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    COALESCE(a.name, p.favorite_author_name),
    COALESCE(s.name, p.favorite_series_name),
    COALESCE(g.name, p.favorite_genre_name),
    COALESCE(b.title, p.favorite_book_name),
    a.photo_url, s.cover_url, b.cover_url,
    ARRAY(
      SELECT writer.name
      FROM public.book_authors AS ba
      JOIN public.authors AS writer ON writer.id = ba.author_id AND writer.user_id = p.id
      WHERE ba.book_id = b.id ORDER BY ba.position
    ),
    ARRAY(
      SELECT DISTINCT writer.name
      FROM public.books AS volume
      JOIN public.book_authors AS ba ON ba.book_id = volume.id
      JOIN public.authors AS writer ON writer.id = ba.author_id AND writer.user_id = p.id
      WHERE volume.series_id = s.id AND volume.user_id = p.id AND volume.status <> 'Wishlist'
      ORDER BY writer.name
    ),
    ARRAY(
      SELECT volume.cover_url
      FROM public.books AS volume
      WHERE volume.series_id = s.id AND volume.user_id = p.id
        AND volume.status <> 'Wishlist' AND NULLIF(btrim(volume.cover_url), '') IS NOT NULL
      ORDER BY volume.volume_number NULLS LAST, volume.title, volume.id
      LIMIT 3
    )
  FROM public.profiles AS p
  LEFT JOIN public.user_settings AS us ON us.user_id = p.id
  LEFT JOIN public.authors AS a ON a.id = p.favorite_author_id AND a.user_id = p.id
  LEFT JOIN public.series AS s ON s.id = p.favorite_series_id AND s.user_id = p.id AND NOT s.is_wishlist_only
  LEFT JOIN public.genres AS g ON g.id = p.favorite_genre_id AND (g.is_system OR g.user_id = p.id)
  LEFT JOIN public.books AS b ON b.id = p.favorite_book_id AND b.user_id = p.id AND b.status <> 'Wishlist'
  WHERE p.id = profile_id
    AND auth.uid() IS NOT NULL
    AND COALESCE(us.privacy -> 'share_favorite_stats', 'true'::jsonb) = 'true'::jsonb;
$$;

REVOKE ALL ON FUNCTION public.get_public_favorite_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_public_favorite_stats(uuid) TO authenticated;
