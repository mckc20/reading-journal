BEGIN;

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

COMMIT;
