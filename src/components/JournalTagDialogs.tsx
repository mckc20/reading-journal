import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Tags, Trash2 } from "lucide-react";
import { CreationDialogContent } from "@/components/redesign/CreationDialogContent";
import SaveCancelBar from "@/components/SaveCancelBar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchPickerInput, searchPickerResultsClassName, searchPickerRowClassName } from "@/components/ui/search-picker";
import { formatJournalDate } from "@/lib/journal";
import { listJournalTagEntries, saveJournalTag, type JournalTagEntry } from "@/lib/journalTagManagement";
import { formatJournalTag, isInternalJournalTag } from "@/lib/journalTags";
import { noteMarkdownToText } from "@/lib/noteFormatting";
import type { JournalEntityType } from "@/types";

export type JournalTagAction = { type: "edit" | "delete"; tag: string };
export type JournalTagEntityNames = Record<JournalEntityType, ReadonlyMap<string, string>>;

const entryTypeLabels = { note: "Thought", quote: "Quote", review: "Review" } as const;
const entryKey = ({ entity_type, entry_id }: JournalTagEntry) => `${entity_type}:${entry_id}`;

type DialogProps = {
  tag: string;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
  onSaved: (tag: string | null) => void;
};

export function EditJournalTagDialog({ tag, names, onClose, onCloseAutoFocus, onSaved }: DialogProps & {
  names: JournalTagEntityNames;
}) {
  const nameId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(tag);
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<JournalTagEntry[]>();
  const [changes, setChanges] = useState(new Map<string, boolean>());
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadError("");
    void listJournalTagEntries(tag).then(
      (result) => { if (!cancelled) setEntries(result); },
      () => { if (!cancelled) setLoadError("Couldn’t load journal entries."); },
    );
    return () => { cancelled = true; };
  }, [tag, retry]);

  const options = useMemo(() => (entries ?? []).map((entry) => {
    const text = noteMarkdownToText(entry.content).replace(/\s+/g, " ");
    const title = `${entryTypeLabels[entry.label] ?? "Thought"} · ${formatJournalDate(entry.entry_date)}`;
    const sourceName = (entry.entity_type === "Standalone" ? undefined : names[entry.entity_type].get(entry.entity_id)) ?? entry.entity_type;
    return { ...entry, text, title, sourceName };
  }), [entries, names]);
  const isSelected = (entry: JournalTagEntry) => changes.get(entryKey(entry)) ?? entry.included;
  const selected = options.filter(isSelected);
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const searched = terms.length ? options.filter((entry) => {
    const searchable = `${entry.text} ${entry.title}`.toLocaleLowerCase();
    return terms.every((term) => searchable.includes(term));
  }) : options;
  const validName = name.trim() !== "" && !isInternalJournalTag(name);
  const canSave = Boolean(entries && validName && (name.trim() !== tag || changes.size));

  function toggle(entry: JournalTagEntry, included: boolean) {
    setChanges((current) => {
      const next = new Map(current);
      const key = entryKey(entry);
      if (included === entry.included) next.delete(key);
      else next.set(key, included);
      return next;
    });
    setSaveError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !canSave || !entries) return;
    const reference = ({ entity_type, entry_id }: JournalTagEntry) => ({ entity_type, entry_id });
    const added = entries.filter((entry) => !entry.included && isSelected(entry)).map(reference);
    const removed = entries.filter((entry) => entry.included && !isSelected(entry)).map(reference);
    setSaving(true);
    setSaveError("");
    try {
      await saveJournalTag(tag, name.trim(), added, removed);
      onSaved(selected.length ? name.trim() : null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Couldn’t save this tag.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <CreationDialogContent className="rj-edit-tag-dialog" title="Edit tag" icon={Tags}
        description="Rename this tag or choose which journal entries use it."
        fitVisualViewport closeDisabled={saving} onCloseAutoFocus={onCloseAutoFocus}>
        <form className="rj-book-form" onSubmit={(event) => void save(event)}>
          <div className="rj-book-form-scroll grid min-w-0 content-start gap-5">
            <div className="space-y-2">
              <Label htmlFor={nameId}>Tag name</Label>
              <Input id={nameId} value={name} disabled={saving} required
                onChange={(event) => { setName(event.target.value); setSaveError(""); }} />
            </div>
            <fieldset className="grid min-w-0 gap-2" disabled={saving}>
              <legend className="mb-2 text-sm font-medium">Journal entries</legend>
              {loadError ? (
                <div className="grid justify-items-start gap-2">
                  <p role="alert" className="text-destructive">{loadError}</p>
                  <Button type="button" variant="outline" onClick={() => setRetry((value) => value + 1)}>Try again</Button>
                </div>
              ) : !entries ? (
                <p role="status" className="text-sm text-muted-foreground">Loading journal entries…</p>
              ) : (
                <>
                  <SearchPickerInput inputRef={searchRef} aria-label="Search journal entries"
                    placeholder="Search journal entries" value={query} onChange={(event) => setQuery(event.target.value)} />
                  {searched.length ? (
                    <ul className={searchPickerResultsClassName} aria-label="Journal entries">
                      {searched.map((entry) => (
                        <li key={entryKey(entry)}>
                          <label className={searchPickerRowClassName}>
                            <input type="checkbox" className="size-[18px] shrink-0 accent-primary"
                              checked={isSelected(entry)} onChange={(event) => toggle(entry, event.target.checked)} />
                            <span className="min-w-0 flex-1 break-words">
                              <span className="line-clamp-2 text-sm">{entry.text || entry.title}</span>
                              <span className="block text-xs text-muted-foreground">
                                {entry.text ? `${entry.title} · ${entry.sourceName}` : entry.sourceName}
                              </span>
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-muted-foreground">No matching journal entries.</p>}
                  <div className="mt-2 grid gap-2">
                    <h3 className="text-sm font-medium">Tagged entries</h3>
                    {selected.length ? (
                      <ul className="grid gap-2" aria-label="Tagged entries">
                        {selected.map((entry) => (
                          <li key={entryKey(entry)} className="flex items-center gap-2 rounded-lg border bg-card p-2 pl-3">
                            <div className="min-w-0 flex-1 break-words">
                              <p className="line-clamp-2 text-sm font-medium">{entry.text || entry.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {entry.text ? `${entry.title} · ${entry.sourceName}` : entry.sourceName}
                              </p>
                            </div>
                            <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${entry.text.slice(0, 80) || entry.title}`}
                              className="text-destructive"
                              onClick={(event) => {
                                toggle(entry, false);
                                if (event.detail === 0) searchRef.current?.focus();
                              }}>
                              <Trash2 aria-hidden="true" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No entries selected.</p>}
                  </div>
                </>
              )}
            </fieldset>
          </div>
          <SaveCancelBar mode="creation-dialog" onCancel={onClose} saving={saving}
            saveDisabled={!canSave} saveLabel="Save changes">
            {saveError && <p role="alert" className="break-words text-destructive">{saveError}</p>}
          </SaveCancelBar>
        </form>
      </CreationDialogContent>
    </Dialog>
  );
}

export function DeleteJournalTagDialog({ tag, onClose, onCloseAutoFocus, onSaved }: DialogProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setError("");
    try {
      await saveJournalTag(tag, null);
      onSaved(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t delete this tag.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !deleting) onClose(); }}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} closeDisabled={deleting} onOpenAutoFocus={event => {
        event.preventDefault();
        cancel.current?.focus();
      }}>
        <DialogTitle>Delete {formatJournalTag(tag)}?</DialogTitle>
        <DialogDescription>This removes the tag from every journal entry that uses it.</DialogDescription>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="destructive" disabled={deleting} onClick={() => void remove()}>
            {deleting ? "Deleting…" : "Delete tag"}
          </Button>
          <Button ref={cancel} type="button" variant="outline" disabled={deleting} onClick={onClose}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
