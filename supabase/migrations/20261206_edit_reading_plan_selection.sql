BEGIN;

GRANT UPDATE (volume_ids) ON public.reading_plans TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_reading_plan_selection() RETURNS trigger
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

DROP TRIGGER reading_plans_validate_selection ON public.reading_plans;
CREATE TRIGGER reading_plans_validate_selection
  BEFORE INSERT OR UPDATE OF volume_ids ON public.reading_plans
  FOR EACH ROW EXECUTE FUNCTION public.validate_reading_plan_selection();

COMMIT;
