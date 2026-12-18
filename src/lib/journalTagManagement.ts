import type { JournalScopeType, JournalEntryLabel } from "@/types";
import { supabase } from "@/lib/supabase";
import { visibleJournalTags } from "@/lib/journalTags";

const journalTables = ["book_journal", "author_journal", "series_journal", "standalone_journal"] as const;

export async function fetchJournalTagOptions(userId: string, signal: AbortSignal): Promise<string[]> {
  const results = await Promise.allSettled(journalTables.map(async (table) => {
    const tags: string[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from(table).select("tags")
        .eq("user_id", userId).not("tags", "is", null)
        .order("id").range(offset, offset + pageSize - 1).abortSignal(signal);
      if (error) throw new Error(error.message);
      for (const row of data ?? []) tags.push(...(row.tags ?? []));
      if (!data || data.length < pageSize) return tags;
    }
  }));
  return visibleJournalTags(results.flatMap((result) => result.status === "fulfilled" ? result.value : []))
    .sort((a, b) => a.localeCompare(b));
}

export interface JournalTagEntryReference {
  entity_type: JournalScopeType;
  entry_id: string;
}

export interface JournalTagEntry extends JournalTagEntryReference {
  entity_id: string;
  entry_date: string;
  content: string;
  label: JournalEntryLabel;
  included: boolean;
}

export async function listJournalTagEntries(tag: string): Promise<JournalTagEntry[]> {
  const entries: JournalTagEntry[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.rpc("list_journal_tag_entries", { p_tag: tag })
      .order("entry_date", { ascending: false }).order("entity_type").order("entry_id")
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);
    entries.push(...(data ?? []));
    if (!data || data.length < pageSize) return entries;
  }
}

export async function saveJournalTag(
  tag: string,
  name: string | null,
  added: JournalTagEntryReference[] = [],
  removed: JournalTagEntryReference[] = [],
): Promise<void> {
  const { error } = await supabase.rpc("manage_journal_tag_entries", {
    p_tag: tag,
    p_name: name,
    p_added: added,
    p_removed: removed,
  });
  if (error) throw new Error(error.message);
}
