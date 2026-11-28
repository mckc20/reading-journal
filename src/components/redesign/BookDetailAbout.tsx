import type { ReactNode } from "react";
import { AboutSection } from "@/components/design";
import { buildBookLibraryFilterPath, MetadataLink } from "@/components/LinkedMetadata";
import { DetailGenreTags } from "./DetailGenreTags";
import { getCatalogueName, getPublicationYear, type LibraryFilterKey } from "@/lib/libraryBookFilters";
import { formatPublicationDateForDisplay } from "@/lib/publicationDate";
import type { Book } from "@/types";

export function externalBookUrl(value?: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    // Older records can contain incomplete URLs.
  }
}

function MetadataRow({ label, value }: { label: string; value: ReactNode }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

export function BookDetailAbout({ book }: { book: Book }) {
  const publicationYear = getPublicationYear(book);
  const isWishlist = book.status === "Wishlist";
  const catalogue = isWishlist ? getCatalogueName(book.metadata_source) : undefined;
  const catalogueUrl = isWishlist ? externalBookUrl(book.metadata_source_url) : undefined;
  const purchaseUrl = isWishlist ? externalBookUrl(book.purchase_url) : undefined;
  function editionValue(key: LibraryFilterKey, value: string, label = value) {
    return isWishlist ? label : <MetadataLink to={buildBookLibraryFilterPath(key, value)}>{label}</MetadataLink>;
  }

  const publication = publicationYear && <MetadataRow key="publication" label="Publication Date" value={
    editionValue("publicationYear", publicationYear, formatPublicationDateForDisplay(book.publication_date))
  } />;
  const format = book.format && <MetadataRow key="format" label="Format" value={editionValue("format", book.format)} />;
  const language = book.language && <MetadataRow key="language" label="Language" value={editionValue("language", book.language)} />;
  const source = book.source && <MetadataRow key="source" label="Source" value={editionValue("source", book.source)} />;
  const isbn = book.isbn && <MetadataRow key="isbn" label="ISBN" value={book.isbn} />;
  const pages = book.total_pages != null && <MetadataRow key="pages" label="Pages" value={book.total_pages} />;
  const details = isWishlist ? [
    publication,
    pages,
    language,
    isbn,
    source,
    (catalogue || catalogueUrl) && <MetadataRow key="catalogue" label={book.source ? "Catalogue" : "Source"} value={
      catalogue ?? (catalogueUrl && new URL(catalogueUrl).hostname)
    } />,
    format,
    book.price != null && <MetadataRow key="price" label="Price" value={book.price} />,
    purchaseUrl && <MetadataRow key="purchase" label="Purchase" value={purchaseUrl} />,
  ] : [format, language, source, publication, pages, isbn];

  return <div>
    <AboutSection className="rj-detail-description" title="About this book" text={book.description}
      titleContent={<DetailGenreTags book={book} />} />
    {details.some(Boolean) && <details className="rj-detail-metadata">
      <summary>More book details</summary>
      <dl>{details}</dl>
    </details>}
  </div>;
}
