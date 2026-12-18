import { normalizeBookJournalEntryRecordFields, type BookJournalEntryRecordFieldsInput } from "@/lib/bookJournal";
import type { AuthorJournalEntryRecord, BookJournalEntryRecord, SeriesJournalEntryRecord } from "@/types";

type LinkedRecord = BookJournalEntryRecord | SeriesJournalEntryRecord | AuthorJournalEntryRecord;

export async function reassignJournalThread(
  entry: LinkedRecord,
  targetId: string,
  fields: BookJournalEntryRecordFieldsInput,
): Promise<LinkedRecord> {
  const { supabase } = await import("./supabase");
  const source = "book_id" in entry ? "book_note" : "series_id" in entry ? "series_note" : "author_note";
  const { data, error } = await supabase.rpc("reassign_journal_thread", {
    p_source: source,
    p_entry_id: entry.id,
    p_target_id: targetId,
    p_fields: normalizeBookJournalEntryRecordFields(fields),
  });
  if (error) throw new Error(error.message);
  return data as LinkedRecord;
}
