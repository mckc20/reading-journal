import { useNavigate, useOutletContext } from "react-router-dom";
import type { AppLayoutOutletContext } from "@/components/AppLayout";
import NextReadPicker from "@/components/NextReadPicker";
import { LibraryCollections as CollectionView } from "@/components/redesign/CollectionsPreview";
import { useBooksContext } from "@/context/BooksContext";
import { useCustomCollections } from "@/hooks/useCustomCollections";
import { collectionMembershipUpdate } from "@/lib/libraryCollections";
import { useLibraryBooks } from "./library/useLibraryBooks";
import { useLibrarySeries } from "./library/useLibrarySeries";

export default function LibraryCollections() {
  const collectionBooks = useLibraryBooks();
  const custom = useCustomCollections();
  const { series, source: seriesSource } = useLibrarySeries();
  const navigate = useNavigate();
  const { openAddBook } = useOutletContext<AppLayoutOutletContext>();
  const { books, updateBook } = useBooksContext();

  return <CollectionView {...collectionBooks} series={series} custom={custom} seriesSource={seriesSource} actions={{
    toReadPicker: <NextReadPicker books={books} disabled={collectionBooks.loading || Boolean(collectionBooks.error)}
      onMove={id => updateBook(id, { status: "Up Next" })} />,
    onCreateBook: (collection, trigger) => openAddBook({
      collectionStatus: collection === "Favorites" ? undefined : collection,
      initiallyFavorite: collection === "Favorites",
      onSaved: () => {},
    }, trigger),
    onCreateCustomBook: openAddBook,
    onAddBook: (collection, id) => updateBook(id, collectionMembershipUpdate(collection)),
    onOpenSeries: id => navigate(`/series/${encodeURIComponent(id)}`),
  }} />;
}
