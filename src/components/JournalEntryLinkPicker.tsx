import { Search, Unlink } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { fetchAllJournalEntriesForLinking, journalEntryLinkTarget } from "@/lib/journalEntryLookup";
import type { JournalLinkTarget } from "@/lib/journalLinks";
import { cn } from "@/lib/utils";

interface JournalEntryLinkPickerProps {
  open: boolean;
  targets?: JournalLinkTarget[];
  trigger: ReactNode;
  className?: string;
  canRemoveLink?: boolean;
  onOpenChange: (open: boolean) => void;
  onRemoveLink?: () => void;
  onSelect: (target: JournalLinkTarget) => void;
}

function searchableText(target: JournalLinkTarget): string {
  return `${target.label} ${target.description}`.toLocaleLowerCase();
}

export default function JournalEntryLinkPicker({
  open,
  targets,
  trigger,
  className,
  canRemoveLink = false,
  onOpenChange,
  onRemoveLink,
  onSelect,
}: JournalEntryLinkPickerProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [loadedTargets, setLoadedTargets] = useState<JournalLinkTarget[] | "error" | null>(null);
  const availableTargets = targets ?? loadedTargets;
  const filteredTargets = useMemo(() => {
    if (!availableTargets || availableTargets === "error") return [];
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery) return availableTargets;
    return availableTargets.filter((target) => searchableText(target).includes(normalizedQuery));
  }, [query, availableTargets]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }

    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open || targets) {
      setLoadedTargets(null);
      return;
    }

    let cancelled = false;
    fetchAllJournalEntriesForLinking()
      .then((entries) => {
        if (!cancelled) {
          setLoadedTargets(entries.map(journalEntryLinkTarget).filter((target) => target !== null));
        }
      })
      .catch(() => {
        if (!cancelled) setLoadedTargets("error");
      });

    return () => { cancelled = true; };
  }, [open, targets]);

  return (
    <div className={cn("relative", className)}>
      {trigger}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <div className="space-y-1">
            <DialogTitle info="Choose an entry from your journal.">Insert journal entry link</DialogTitle>
          </div>
          {canRemoveLink && (
            <button
              type="button"
              className="mb-2 flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                onRemoveLink?.();
                onOpenChange(false);
              }}
            >
              <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
              Remove link
            </button>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              ref={searchRef}
              value={query}
              aria-label="Search entries"
              placeholder="Search entries"
              className="h-8 pl-8 text-sm"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <div className="max-h-80 space-y-1 overflow-y-auto pr-1">
            {filteredTargets.length > 0 ? (
              filteredTargets.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  className="w-full rounded-md px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onSelect(target)}
                >
                  <span className="block truncate text-sm font-medium">{target.label}</span>
                  {target.description && (
                    <span className="block truncate text-xs text-muted-foreground">{target.description}</span>
                  )}
                </button>
              ))
            ) : (
              <p role="status" className="px-2.5 py-3 text-sm text-muted-foreground">
                {availableTargets === null
                  ? "Loading entries…"
                  : availableTargets === "error"
                    ? "Could not load journal entries. Reopen the picker to try again."
                    : "No entries found."}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
