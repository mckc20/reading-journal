BEGIN;

ALTER TABLE public.reading_plans
  ADD COLUMN target_unit text,
  ADD COLUMN target_value integer,
  ADD CONSTRAINT reading_plans_target_valid CHECK (
    (target_unit IS NULL AND target_value IS NULL)
    OR (book_id IS NOT NULL AND deadline IS NOT NULL AND target_unit IS NOT NULL
      AND target_value IS NOT NULL AND target_value > 0
      AND (target_unit = 'page' OR (target_unit = 'percentage' AND target_value <= 100)))
  );

GRANT INSERT (target_unit, target_value), UPDATE (target_unit, target_value)
  ON public.reading_plans TO authenticated;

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

COMMIT;
