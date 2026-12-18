import { normalizeBookJournalEntryRecordFields, type BookJournalEntryRecordFieldsInput } from "@/lib/bookJournal";
import { withJournalMedia } from "@/lib/journalMedia";
import type { StandaloneJournalEntryRecord } from "@/types";

export async function fetchStandaloneJournalEntries(
  { includeReplies = false, includeMedia = true }: { includeReplies?: boolean; includeMedia?: boolean } = {},
): Promise<StandaloneJournalEntryRecord[]> {
  const { supabase } = await import("./supabase");
  const entries: StandaloneJournalEntryRecord[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    let query = supabase.from("standalone_journal").select("*");
    if (!includeReplies) query = query.is("parent_entry_id", null);
    const { data, error } = await query.order("id").range(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);
    entries.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return includeMedia ? withJournalMedia("standalone_note", entries) : entries;
}

export async function getStandaloneJournalReplies(entryId: string): Promise<StandaloneJournalEntryRecord[]> {
  const { supabase } = await import("./supabase");
  const { data, error } = await supabase.from("standalone_journal").select("*")
    .eq("parent_entry_id", entryId).order("entry_date").order("created_at");
  if (error) throw new Error(error.message);
  return withJournalMedia("standalone_note", data ?? []);
}

export async function saveStandaloneJournalEntry(
  fields: BookJournalEntryRecordFieldsInput,
  entry: { userId: string; id?: string },
): Promise<StandaloneJournalEntryRecord> {
  const { supabase } = await import("./supabase");
  const payload = normalizeBookJournalEntryRecordFields(fields);
  const table = supabase.from("standalone_journal");
  const query = entry.id
    ? table.update(payload).eq("id", entry.id)
    : table.insert({ ...payload, user_id: entry.userId });
  const { data, error } = await query.select().single();
  if (error) throw new Error(error.message);
  const [saved] = await withJournalMedia("standalone_note", [data as StandaloneJournalEntryRecord]);
  return saved;
}

export async function deleteStandaloneJournalEntry(entryId: string): Promise<void> {
  const { supabase } = await import("./supabase");
  const { error } = await supabase.from("standalone_journal").delete().eq("id", entryId);
  if (error) throw new Error(error.message);
}
