BEGIN;

ALTER TABLE public.reading_plans
  ALTER COLUMN deadline DROP NOT NULL,
  ADD COLUMN target_start_date date,
  DROP CONSTRAINT reading_plans_dates_valid,
  ADD CONSTRAINT reading_plans_dates_valid CHECK (
    (deadline IS NOT NULL AND target_start_date IS NULL AND deadline BETWEEN start_date AND DATE '9999-12-31')
    OR (deadline IS NULL AND target_start_date IS NOT NULL AND target_start_date BETWEEN start_date AND DATE '9999-12-31')
  );

GRANT INSERT (target_start_date), UPDATE (target_start_date) ON public.reading_plans TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_reading_plan_dates() RETURNS trigger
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

CREATE OR REPLACE FUNCTION public.validate_reading_plan_selection() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  eligible_books integer;
  is_start_plan boolean := NEW.target_start_date IS NOT NULL;
BEGIN
  IF NEW.series_id IS NOT NULL THEN
    PERFORM 1 FROM public.series WHERE id = NEW.series_id AND user_id = NEW.user_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose a series from your library.' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT count(*) INTO eligible_books FROM (
    SELECT id FROM public.books
    WHERE user_id = NEW.user_id AND status NOT IN ('Wishlist', 'Finished')
      AND (
        (NEW.series_id IS NULL AND id = NEW.book_id)
        OR (NEW.series_id IS NOT NULL AND series_id = NEW.series_id AND id = ANY(NEW.volume_ids))
      )
      AND (NOT is_start_plan OR (status IN ('To Read', 'Up Next') AND date_started IS NULL AND coalesce(current_page, 0) = 0))
    ORDER BY id FOR SHARE
  ) AS eligible;

  -- Duplicates and null IDs also produce fewer eligible books than array slots.
  IF eligible_books = 0 OR eligible_books <> coalesce(cardinality(NEW.volume_ids), 1) THEN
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

DROP TRIGGER reading_plans_validate_dates ON public.reading_plans;
CREATE TRIGGER reading_plans_validate_dates
  BEFORE INSERT OR UPDATE OF deadline, target_start_date, reader_zone ON public.reading_plans
  FOR EACH ROW EXECUTE FUNCTION public.validate_reading_plan_dates();

COMMIT;
