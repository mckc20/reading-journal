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
