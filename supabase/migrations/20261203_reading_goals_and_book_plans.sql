BEGIN;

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
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  deadline date NOT NULL,
  reader_zone text NOT NULL,
  CONSTRAINT reading_plans_dates_valid CHECK (
    deadline <= DATE '9999-12-31' AND deadline >= start_date
  )
);

CREATE INDEX reading_goals_user_id_idx ON public.reading_goals (user_id);
CREATE INDEX reading_plans_user_id_idx ON public.reading_plans (user_id);
CREATE INDEX reading_plans_book_id_idx ON public.reading_plans (book_id);

ALTER TABLE public.reading_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_plans ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.reading_goals, public.reading_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.reading_goals, public.reading_plans TO authenticated;
GRANT INSERT (period, start_date, end_date, minimum_books, stretch_books),
  UPDATE (period, start_date, end_date, minimum_books, stretch_books)
  ON public.reading_goals TO authenticated;
GRANT INSERT (book_id, deadline, reader_zone), UPDATE (deadline, reader_zone)
  ON public.reading_plans TO authenticated;

CREATE POLICY reading_goals_owner ON public.reading_goals FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY reading_plans_owner ON public.reading_plans FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.validate_reading_plan_dates() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE reader_today date;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = NEW.reader_zone) THEN
    RAISE EXCEPTION 'Choose a valid time zone.' USING ERRCODE = '23514';
  END IF;
  reader_today := (statement_timestamp() AT TIME ZONE NEW.reader_zone)::date;
  IF TG_OP = 'INSERT' THEN
    NEW.start_date := reader_today;
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.deadline IS DISTINCT FROM OLD.deadline)
    AND (NOT isfinite(NEW.deadline) OR NEW.deadline < reader_today) THEN
    RAISE EXCEPTION 'Choose a deadline of today or later.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.validate_reading_plan_selection() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.books
  WHERE id = NEW.book_id AND user_id = NEW.user_id AND status NOT IN ('Wishlist', 'Finished')
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose an unfinished book from your library.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_reading_plan_dates(), public.validate_reading_plan_selection()
  FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reading_plans_validate_dates
  BEFORE INSERT OR UPDATE OF deadline, reader_zone ON public.reading_plans
  FOR EACH ROW EXECUTE FUNCTION public.validate_reading_plan_dates();
CREATE TRIGGER reading_plans_validate_selection
  BEFORE INSERT ON public.reading_plans
  FOR EACH ROW EXECUTE FUNCTION public.validate_reading_plan_selection();

COMMIT;
