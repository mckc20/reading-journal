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

-- Publish only the four labels explicitly chosen by the profile owner.
CREATE OR REPLACE FUNCTION public.get_public_favorite_stats(profile_id uuid)
RETURNS TABLE (author text, series text, genre text, book text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT a.name, s.name, g.name, b.title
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
