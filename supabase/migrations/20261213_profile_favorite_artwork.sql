DROP FUNCTION IF EXISTS public.get_public_favorite_stats(uuid);

-- Publish the selected favorites and their artwork, without exposing library records.
CREATE OR REPLACE FUNCTION public.get_public_favorite_stats(profile_id uuid)
RETURNS TABLE (
  author text, series text, genre text, book text,
  author_photo_url text, series_cover_url text, book_cover_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT a.name, s.name, g.name, b.title, a.photo_url, s.cover_url, b.cover_url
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
