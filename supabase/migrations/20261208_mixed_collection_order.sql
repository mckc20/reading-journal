BEGIN;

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

COMMIT;
