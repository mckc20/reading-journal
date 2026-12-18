BEGIN;

ALTER TABLE public.reading_plans
  ALTER COLUMN book_id DROP NOT NULL,
  ADD COLUMN series_id uuid REFERENCES public.series(id) ON DELETE CASCADE,
  ADD COLUMN volume_ids uuid[],
  ADD CONSTRAINT reading_plans_selection_valid CHECK (
    (book_id IS NOT NULL AND series_id IS NULL AND volume_ids IS NULL)
    OR (book_id IS NULL AND series_id IS NOT NULL AND volume_ids IS NOT NULL
      AND cardinality(volume_ids) > 0 AND array_ndims(volume_ids) = 1 AND array_lower(volume_ids, 1) = 1)
  );

CREATE INDEX reading_plans_series_id_idx ON public.reading_plans (series_id);
GRANT INSERT (series_id, volume_ids) ON public.reading_plans TO authenticated;

-- A series selection is stored in this row so it is created atomically. Keep
-- its original IDs even after a book is removed, so a missing volume is visible.
CREATE OR REPLACE FUNCTION public.validate_reading_plan_selection() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE eligible_volumes integer;
BEGIN
  IF NEW.series_id IS NULL THEN
    PERFORM 1 FROM public.books
    WHERE id = NEW.book_id AND user_id = NEW.user_id AND status NOT IN ('Wishlist', 'Finished')
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose an unfinished book from your library.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  PERFORM 1 FROM public.series WHERE id = NEW.series_id AND user_id = NEW.user_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose a series from your library.' USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO eligible_volumes FROM (
    SELECT id FROM public.books
    WHERE id = ANY(NEW.volume_ids) AND series_id = NEW.series_id AND user_id = NEW.user_id
      AND status NOT IN ('Wishlist', 'Finished')
    ORDER BY id FOR SHARE
  ) AS eligible;

  -- Duplicates and null IDs also produce fewer eligible books than array slots.
  IF NEW.volume_ids IS NULL OR eligible_volumes = 0 OR eligible_volumes <> cardinality(NEW.volume_ids) THEN
    RAISE EXCEPTION 'Choose one or more distinct unfinished volumes from this series.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
