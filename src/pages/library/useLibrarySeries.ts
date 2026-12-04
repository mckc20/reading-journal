import { useMemo } from "react";
import { useBooksContext } from "@/context/BooksContext";
import { useSeries } from "@/hooks/useSeries";
import { buildVisibleSeriesGroups, type SeriesBookGroup } from "@/lib/libraryShelves";

export interface LibrarySeriesSource {
  groups: SeriesBookGroup[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function useLibrarySeries() {
  const { books, wishlistBooks, loading, error, reload } = useBooksContext();
  const series = useSeries();
  const groups = useMemo(() => buildVisibleSeriesGroups([...books, ...wishlistBooks], series.series)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }) || a.seriesId.localeCompare(b.seriesId)),
  [books, wishlistBooks, series.series]);

  const source: LibrarySeriesSource = {
    groups,
    loading: loading || series.loading,
    error: error ?? series.error,
    onRetry: () => {
      if (error) void reload();
      if (series.error) void series.reload().catch(() => undefined);
    },
  };
  return { series: series.series, source };
}
