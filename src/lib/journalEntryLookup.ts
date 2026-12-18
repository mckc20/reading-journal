import { withJournalMedia } from "@/lib/journalMedia";
import {
  authorJournalEntryToJournalEntry,
  bookJournalEntryToJournalEntry,
  formatJournalDate,
  getJournalEntryTypeLabel,
  getManualJournalEntryRecord,
  seriesJournalEntryToJournalEntry,
  sortJournalEntries,
  standaloneJournalEntryToJournalEntry,
  type JournalTimelineEntry,
} from "@/lib/journal";
import { bookJournalHref, entityJournalHref, extractJournalEntryPublicIds, journalHrefForPublicId, type JournalLinkTarget } from "@/lib/journalLinks";
import { noteMarkdownToText } from "@/lib/noteFormatting";
import type {
  AuthorJournalEntryRecord,
  BookJournalEntryRecord,
  SeriesJournalEntryRecord,
  StandaloneJournalEntryRecord,
} from "@/types";

export type ResolvedJournalEntry =
  | { source: "book_note"; record: BookJournalEntryRecord; href: string }
  | { source: "series_note"; record: SeriesJournalEntryRecord; href: string }
  | { source: "author_note"; record: AuthorJournalEntryRecord; href: string }
  | { source: "standalone_note"; record: StandaloneJournalEntryRecord; href: string };

export interface JournalBacklink {
  entry: JournalTimelineEntry;
  publicId: string;
  href: string;
}

function errorToJournalEntryLookupError(error: unknown): Error {
  if (error instanceof Error) return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return new Error(message);
  }
  return new Error("Journal entry request failed");
}

function uniqueEntriesByPublicId(entries: JournalTimelineEntry[]): JournalTimelineEntry[] {
  const unique = new Map<string, JournalTimelineEntry>();

  entries.forEach((entry) => {
    if (entry.source === "generated_book_event") return;
    const publicId = getJournalEntryPublicId(entry);
    if (publicId) unique.set(publicId, entry);
  });

  return sortJournalEntries([...unique.values()]);
}

export function getJournalEntryPublicId(entry: JournalTimelineEntry): string | null {
  return entry.source === "generated_book_event" ? null : getManualJournalEntryRecord(entry).public_id ?? null;
}

export function journalEntryLinkTarget(entry: JournalTimelineEntry): JournalLinkTarget | null {
  if (entry.source === "generated_book_event") return null;
  const record = getManualJournalEntryRecord(entry);
  const publicId = record.public_id;
  if (!publicId) return null;

  const content = noteMarkdownToText(record.content).replace(/\s+/g, " ");
  const preview = content.length > 90 ? `${content.slice(0, 87).trim()}...` : content;
  return {
    id: entry.id,
    publicId,
    label: `${getJournalEntryTypeLabel(entry)} · ${formatJournalDate(record.entry_date)}`,
    description: [record.page_start ? `p. ${record.page_start}` : null, preview].filter(Boolean).join(" · "),
    href: journalHrefForPublicId(publicId),
  };
}

export async function resolveJournalEntryByPublicId(publicId: string): Promise<ResolvedJournalEntry | null> {
  const { supabase } = await import("./supabase");
  const [bookResult, seriesResult, authorResult, standaloneResult] = await Promise.all([
    supabase.from("book_journal").select("*").eq("public_id", publicId).maybeSingle(),
    supabase.from("series_journal").select("*").eq("public_id", publicId).maybeSingle(),
    supabase.from("author_journal").select("*").eq("public_id", publicId).maybeSingle(),
    supabase.from("standalone_journal").select("*").eq("public_id", publicId).maybeSingle(),
  ]);

  if (bookResult.error) throw errorToJournalEntryLookupError(bookResult.error);
  if (seriesResult.error) throw errorToJournalEntryLookupError(seriesResult.error);
  if (authorResult.error) throw errorToJournalEntryLookupError(authorResult.error);
  if (standaloneResult.error) throw errorToJournalEntryLookupError(standaloneResult.error);

  if (bookResult.data) {
    const record = (await withJournalMedia("book_note", [bookResult.data as BookJournalEntryRecord]))[0];
    return {
      source: "book_note",
      record,
      href: bookJournalHref(record.book_id, new URLSearchParams({ entry: record.id })),
    };
  }

  if (seriesResult.data) {
    const record = (await withJournalMedia("series_note", [seriesResult.data as SeriesJournalEntryRecord]))[0];
    return {
      source: "series_note",
      record,
      href: entityJournalHref("series", record.series_id, new URLSearchParams({ entry: record.id })),
    };
  }

  if (authorResult.data) {
    const record = (await withJournalMedia("author_note", [authorResult.data as AuthorJournalEntryRecord]))[0];
    return {
      source: "author_note",
      record,
      href: entityJournalHref("author", record.author_id, new URLSearchParams({ entry: record.id })),
    };
  }

  if (standaloneResult.data) {
    const [record] = await withJournalMedia("standalone_note", [standaloneResult.data as StandaloneJournalEntryRecord]);
    const params = new URLSearchParams({ tab: "standalone", entry: record.id });
    return { source: "standalone_note", record, href: `/library/journal?${params}` };
  }

  return null;
}

export function buildJournalBacklinks(
  entries: JournalTimelineEntry[],
  currentPublicId: string,
): JournalBacklink[] {
  return uniqueEntriesByPublicId(entries)
    .filter((entry) => getJournalEntryPublicId(entry) !== currentPublicId)
    .filter((entry) => extractJournalEntryPublicIds(entryContent(entry)).includes(currentPublicId))
    .map((entry) => {
      const publicId = getJournalEntryPublicId(entry) as string;
      return {
        entry,
        publicId,
        href: `/journal/${encodeURIComponent(publicId)}`,
      };
    });
}

function entryContent(entry: JournalTimelineEntry): string {
  return entry.source === "generated_book_event" ? "" : getManualJournalEntryRecord(entry).content;
}

export async function fetchAllJournalEntriesForLinking(): Promise<JournalTimelineEntry[]> {
  const { fetchAllBookJournalEntryRecords } = await import("@/lib/bookJournal");
  const { fetchAllSeriesJournalEntryRecords } = await import("@/lib/seriesJournal");
  const { fetchAllAuthorJournalEntryRecords } = await import("@/lib/authorJournal");

  const { fetchStandaloneJournalEntries } = await import("@/lib/standaloneJournal");

  const options = { includeReplies: true, includeMedia: false };
  const [bookEntries, seriesEntries, authorEntries, standaloneEntries] = await Promise.all([
    fetchAllBookJournalEntryRecords(options),
    fetchAllSeriesJournalEntryRecords(options),
    fetchAllAuthorJournalEntryRecords(options),
    fetchStandaloneJournalEntries(options),
  ]);

  return sortJournalEntries([
    ...bookEntries.map(bookJournalEntryToJournalEntry),
    ...seriesEntries.map(seriesJournalEntryToJournalEntry),
    ...authorEntries.map(authorJournalEntryToJournalEntry),
    ...standaloneEntries.map(standaloneJournalEntryToJournalEntry),
  ]);
}
