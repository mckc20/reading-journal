import {
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  CheckCircle2,
  Clock,
  CornerDownRight,
  Eye,
  EyeOff,
  Flag,
  Info,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Quote,
  Reply,
  Share2,
  Star,
  StickyNote,
  StickyNoteOff,
  StickyNotePlus,
  StickyNotes,
  TrendingUp,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import AddJournalEntryDialog, { JournalEntryForm } from "@/components/AddJournalEntryDialog";
import FormattedNoteContent from "@/components/FormattedNoteContent";
import JournalEntryMediaContent from "@/components/JournalEntryMediaContent";
import JournalEntryCard, { JournalEntryDate, JournalEntryExcerpt, JournalEntryReadButton } from "@/components/JournalEntryCard";
import { JournalEntryTagLink } from "@/components/JournalEntryTagLink";
import { MetadataLink } from "@/components/LinkedMetadata";
import QuoteBlock from "@/components/QuoteBlock";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import {
  deleteAuthorJournalEntryRecord,
  getAuthorJournalReplies,
  updateAuthorJournalEntryRecord,
} from "@/lib/authorJournal";
import {
  deleteBookJournalEntryRecord,
  getBookJournalReplies,
  updateBookJournalEntryRecord,
  type BookJournalEntryRecordFieldsInput,
} from "@/lib/bookJournal";
import {
  GENERATED_EVENT_NOTE_TAG_PREFIX,
  READING_LOG_NOTE_TAG_PREFIX,
  normalizeJournalTags,
  visibleJournalTags,
} from "@/lib/journalTags";
import {
  fetchHiddenJournalEntries,
  getHiddenJournalEntryKeys,
  getJournalVisibilityKey,
  hideJournalEntry,
  restoreJournalEntry,
} from "@/lib/journalVisibility";
import {
  buildJournalBacklinks,
  fetchAllJournalEntriesForLinking,
  getJournalEntryPublicId,
  journalEntryLinkTarget,
  type JournalBacklink,
} from "@/lib/journalEntryLookup";
import {
  authorJournalEntryToJournalEntry,
  bookJournalEntryToJournalEntry,
  formatJournalDate,
  getJournalEntryTags,
  getJournalEntryTypeLabel,
  getManualJournalEntryRecord as getManualNote,
  isThoughtJournalEntry,
  seriesJournalEntryToJournalEntry,
  sortJournalEntries,
  standaloneJournalEntryToJournalEntry,
  type AuthorJournalEntryRecordJournalEntry,
  type BookJournalEntryRecordJournalEntry,
  type GeneratedBookJournalEntry,
  type JournalTimelineEntry,
  type ManualJournalTimelineEntry,
  type SeriesJournalEntryRecordJournalEntry,
} from "@/lib/journal";
import { journalRouteForPublicId, type JournalLinkTarget } from "@/lib/journalLinks";
import {
  deleteSeriesJournalEntryRecord,
  getSeriesJournalReplies,
  updateSeriesJournalEntryRecord,
} from "@/lib/seriesJournal";
import { deleteStandaloneJournalEntry, getStandaloneJournalReplies, saveStandaloneJournalEntry } from "@/lib/standaloneJournal";
import { cn } from "@/lib/utils";
import type { JournalScopeType, ManualJournalEntryRecord } from "@/types";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

interface JournalEntryEntityPreview {
  title: string;
  href: string;
  thumbnail: ReactNode;
}

interface JournalTimelineProps {
  entries: JournalTimelineEntry[];
  generatedReferenceEntries?: GeneratedBookJournalEntry[];
  emptyMessage?: ReactNode;
  className?: string;
  layout?: "timeline" | "cards" | "list";
  listView?: {
    matchesEntry?: (entry: ManualJournalTimelineEntry) => boolean;
    matchesReply?: (entry: ManualJournalTimelineEntry) => boolean;
    compareEntries?: (left: ManualJournalTimelineEntry, right: ManualJournalTimelineEntry) => number;
    tagFilterActive?: boolean;
    getEntityPreview?: (entry: ManualJournalTimelineEntry) => JournalEntryEntityPreview | undefined;
  };
  renderListControls?: (tags: string[] | null) => ReactNode;
  sortMode?: "entry-date" | "date-added" | "book-progress";
  selectedEntryId?: string | null;
  initialEntryLimit?: number;
  previewMode?: boolean;
  inlineComposer?: {
    open: boolean;
    entity: { type: "Book"; id: string } | { type: "Series"; id: string } | { type: "Author"; id: string };
    initialBookId?: string;
    initialTags?: string[];
    onOpenChange: (open: boolean) => void;
  };
  onEntryUpdated?: (entry: JournalTimelineEntry) => void;
  onEntryEdit?: (entry: JournalTimelineEntry) => void;
  onEntryCreated?: (entry: JournalTimelineEntry) => void;
  onEntryDeleted?: (entry: JournalTimelineEntry) => void;
}

type JournalReplyHandler = (entry: JournalTimelineEntry, trigger: HTMLButtonElement | null) => void;
type JournalEditHandler = (entry: ManualJournalTimelineEntry, trigger: HTMLButtonElement | null) => void;
type GeneratedSession = NonNullable<NonNullable<GeneratedBookJournalEntry["metadata"]>["sessions"]>[number];
type GeneratedNoteTarget = {
  entry: GeneratedBookJournalEntry;
  session?: GeneratedSession;
};
type PendingDeleteTarget =
  | { type: "entry"; entry: ManualJournalTimelineEntry }
  | { type: "note"; entry: ManualJournalTimelineEntry };
type PendingRelationshipAction = { type: "unattach"; entry: ManualJournalTimelineEntry };

function formatJournalTime(value: string): string {
  const dateValue = value.includes("T") ? value : `${value}T00:00:00`;

  return new Date(dateValue).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatTimelineDateParts(value: string): { day: string; month: string; year: string } {
  const dateValue = value.includes("T") ? value : `${value}T00:00:00`;
  const date = new Date(dateValue);
  return {
    day: date.toLocaleDateString(undefined, { day: "2-digit" }),
    month: date.toLocaleDateString(undefined, { month: "short" }).toLocaleUpperCase(),
    year: date.toLocaleDateString(undefined, { year: "numeric" }),
  };
}

function isBookJournalEntryRecordEntry(entry: JournalTimelineEntry): entry is BookJournalEntryRecordJournalEntry {
  return entry.source === "book_note";
}

function isSeriesJournalEntryRecordEntry(entry: JournalTimelineEntry): entry is SeriesJournalEntryRecordJournalEntry {
  return entry.source === "series_note";
}

function isAuthorJournalEntryRecordEntry(entry: JournalTimelineEntry): entry is AuthorJournalEntryRecordJournalEntry {
  return entry.source === "author_note";
}

function isGeneratedBookEntry(entry: JournalTimelineEntry): entry is GeneratedBookJournalEntry {
  return entry.source === "generated_book_event";
}

function getManualNoteMedia(
  entry: ManualJournalTimelineEntry,
) {
  return getManualNote(entry).media ?? [];
}

function isManualEntry(
  entry: JournalTimelineEntry,
): entry is ManualJournalTimelineEntry {
  return !isGeneratedBookEntry(entry);
}

function isReplyEntry(entry: JournalTimelineEntry): boolean {
  return isManualEntry(entry) && Boolean(getManualNote(entry).parent_entry_id);
}

function isGeneratedAttachableEntry(entry: JournalTimelineEntry): entry is GeneratedBookJournalEntry {
  return isGeneratedBookEntry(entry) && entry.entityType === "Book";
}

function getGeneratedEventNoteTag(entry: GeneratedBookJournalEntry): string {
  return `${GENERATED_EVENT_NOTE_TAG_PREFIX}${entry.sourceId}`;
}

function getReadingLogNoteTag(sessionId: string): string {
  return `${READING_LOG_NOTE_TAG_PREFIX}${sessionId}`;
}

function getReadingLogSessionIdFromTag(tag: string): string | null {
  return tag.startsWith(READING_LOG_NOTE_TAG_PREFIX)
    ? tag.slice(READING_LOG_NOTE_TAG_PREFIX.length)
    : null;
}

function getGeneratedTargetTags(target: GeneratedNoteTarget): string[] {
  if (target.session) return [getReadingLogNoteTag(target.session.id)];
  return [getGeneratedEventNoteTag(target.entry)];
}

function getAttachedGeneratedNoteTags(entry: ManualJournalTimelineEntry): string[] {
  return normalizeJournalTags(getManualNote(entry).tags).filter(
    (tag) => tag.startsWith(GENERATED_EVENT_NOTE_TAG_PREFIX) || tag.startsWith(READING_LOG_NOTE_TAG_PREFIX),
  );
}

function isAttachedGeneratedNote(entry: JournalTimelineEntry): entry is ManualJournalTimelineEntry {
  return isManualEntry(entry) && getAttachedGeneratedNoteTags(entry).length > 0;
}

function isAttachedNote(entry: JournalTimelineEntry): entry is ManualJournalTimelineEntry {
  return isManualEntry(entry) && (isReplyEntry(entry) || isAttachedGeneratedNote(entry));
}

function sameManualJournalSource(left: ManualJournalTimelineEntry, right: ManualJournalTimelineEntry): boolean {
  return left.source === right.source;
}

function getGeneratedEntryNoteTags(entry: GeneratedBookJournalEntry): string[] {
  const sessions = entry.metadata?.sessions ?? [];
  if (entry.type === "reading_session" && sessions.length > 0) {
    return sessions.map((session) => getReadingLogNoteTag(session.id));
  }
  return [getGeneratedEventNoteTag(entry)];
}

function formatManualPage(note: ManualJournalEntryRecord): string | null {
  return note.page_start ? `p. ${note.page_start}` : null;
}

function TimelineTags({ entry }: { entry: ManualJournalTimelineEntry }) {
  const visibleTags = visibleJournalTags(getJournalEntryTags(entry));
  if (visibleTags.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-1">
      {visibleTags.map((tag) => (
        <JournalEntryTagLink key={tag} tag={tag} entityType={entry.entityType} badge />
      ))}
    </div>
  );
}

function reviewBookTitle(entry: JournalTimelineEntry): string | null {
  return isBookJournalEntryRecordEntry(entry) ? entry.relatedBookTitle ?? null : null;
}

function isRelatedBookEntry(entry: JournalTimelineEntry): boolean {
  return isBookJournalEntryRecordEntry(entry) && Boolean(entry.relatedContext);
}

function isEntityOwnedEntry(entry: JournalTimelineEntry): boolean {
  return isSeriesJournalEntryRecordEntry(entry) || isAuthorJournalEntryRecordEntry(entry);
}

function displayEntryTitle(entry: JournalTimelineEntry): ReactNode | null {
  if (isGeneratedBookEntry(entry)) return entry.label;
  if (entry.type !== "review") return null;
  const title = reviewBookTitle(entry);
  if (title) {
    return (
      <>
        Review of <span className="font-serif italic">{title}</span>
      </>
    );
  }

  return "Review";
}

function isSavedEntry(entry: JournalTimelineEntry): boolean {
  return isManualEntry(entry) ? Boolean(getManualNote(entry).is_favorite) : false;
}

function InfoField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-[0.65rem] font-medium uppercase text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm">{value}</p>
    </div>
  );
}

function entryContentText(entry: JournalTimelineEntry): string {
  if (isGeneratedBookEntry(entry)) return [entry.label, entry.description].filter(Boolean).join("\n");
  return getManualNote(entry).content;
}

function getEntryAttribution(entry: JournalTimelineEntry): string | null {
  return isManualEntry(entry) ? getManualNote(entry).attribution ?? null : null;
}

function buildEntryShareText(entry: JournalTimelineEntry): string {
  const lines = [
    entryTitle(entry),
    entryContentText(entry),
    getEntryAttribution(entry) ? `Attribution: ${getEntryAttribution(entry)}` : null,
    entryPage(entry) ? `Page: ${entryPage(entry)}` : null,
    `Date: ${formatJournalDate(entryDate(entry))}`,
    `Type: ${getJournalEntryTypeLabel(entry)}`,
    isBookJournalEntryRecordEntry(entry) && entry.relatedBookTitle ? `Related book: ${entry.relatedBookTitle}` : null,
    isGeneratedBookEntry(entry) && formatAutomaticEventDetails(entry) ? `Event details: ${formatAutomaticEventDetails(entry)}` : null,
    isGeneratedBookEntry(entry) && formatGeneratedSessionTime(entry) ? `Event time: ${formatGeneratedSessionTime(entry)}` : null,
  ].filter((line): line is string => Boolean(line));

  return lines.join("\n\n");
}

function JournalEntryActionsMenu({
  entry,
  busy,
  isHidden,
  attachedCount = 0,
  onToggleSaved,
  onReply,
  onAttach,
  onUnattach,
  onToggleHidden,
  onEdit,
  onDelete,
  allowAttach = true,
  className,
}: {
  entry: JournalTimelineEntry;
  busy: boolean;
  isHidden: boolean;
  attachedCount?: number;
  onToggleSaved?: (entry: JournalTimelineEntry) => void;
  onReply?: JournalReplyHandler;
  onAttach?: (entry: ManualJournalTimelineEntry) => void;
  onUnattach?: (entry: ManualJournalTimelineEntry) => void;
  onToggleHidden?: (entry: JournalTimelineEntry) => void;
  onEdit?: JournalEditHandler;
  onDelete?: (entry: ManualJournalTimelineEntry) => void;
  allowAttach?: boolean;
  className?: string;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"actions" | "info">("actions");
  const [shareStatus, setShareStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [menuPlacement, setMenuPlacement] = useState<"top" | "bottom">("bottom");
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number } | null>(null);
  const canReply = Boolean(onReply) && (
    isGeneratedAttachableEntry(entry) ||
    (isManualEntry(entry) && !isReplyEntry(entry) && !isAttachedGeneratedNote(entry))
  );
  const canAttach = allowAttach && isManualEntry(entry) && !isAttachedNote(entry) && Boolean(onAttach);
  const canUnattach = isAttachedNote(entry) && Boolean(onUnattach);
  const canSave = isManualEntry(entry) && Boolean(onToggleSaved);
  const canEdit = isManualEntry(entry) && Boolean(onEdit);
  const canDelete = isManualEntry(entry) && Boolean(onDelete);
  const hasActions = canReply || canSave || canAttach || canUnattach || Boolean(onToggleHidden) || canEdit || canDelete;
  const entryTags = visibleJournalTags(getJournalEntryTags(entry));
  const generatedSessionTime = isGeneratedBookEntry(entry) ? formatGeneratedSessionTime(entry) : null;

  useEffect(() => {
    if (!open) return;

    function updateMenuPlacement() {
      const button = buttonRef.current;
      if (!button) return;

      const buttonRect = button.getBoundingClientRect();
      const menuHeight = menuRef.current?.offsetHeight ?? 360;
      const menuWidth = menuRef.current?.offsetWidth ?? 264;
      const viewportPadding = 12;
      let clippingTop = viewportPadding;
      let clippingBottom = window.innerHeight - viewportPadding;
      let ancestor = button.parentElement;

      while (ancestor) {
        const styles = window.getComputedStyle(ancestor);
        const clipsOverflow = /(auto|scroll|hidden)/.test(`${styles.overflow}${styles.overflowY}${styles.overflowX}`);

        if (clipsOverflow) {
          const ancestorRect = ancestor.getBoundingClientRect();
          clippingTop = Math.max(clippingTop, ancestorRect.top + viewportPadding);
          clippingBottom = Math.min(clippingBottom, ancestorRect.bottom - viewportPadding);
        }

        ancestor = ancestor.parentElement;
      }

      const spaceBelow = clippingBottom - buttonRect.bottom;
      const spaceAbove = buttonRect.top - clippingTop;
      const placement = spaceBelow < menuHeight && spaceAbove > spaceBelow ? "top" : "bottom";
      const left = Math.min(
        Math.max(viewportPadding, buttonRect.right - menuWidth),
        window.innerWidth - menuWidth - viewportPadding,
      );
      const top = placement === "top"
        ? Math.max(clippingTop, buttonRect.top - menuHeight - 4)
        : Math.min(clippingBottom - menuHeight, buttonRect.bottom + 4);

      setMenuPlacement(placement);
      setMenuPosition({ left, top });
    }

    updateMenuPlacement();
    window.requestAnimationFrame(updateMenuPlacement);

    function handlePointerDown(event: Event) {
      const target = event.target as Node | null;
      if (target && (buttonRef.current?.contains(target) || menuRef.current?.contains(target))) return;
      setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updateMenuPlacement);
    window.addEventListener("scroll", updateMenuPlacement, true);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updateMenuPlacement);
      window.removeEventListener("scroll", updateMenuPlacement, true);
    };
  }, [open, view]);

  if (!hasActions) return null;

  function runAction(action: () => void) {
    setOpen(false);
    setView("actions");
    action();
  }

  async function shareEntry() {
    try {
      await navigator.clipboard.writeText(buildEntryShareText(entry));
      setShareStatus("copied");
    } catch {
      setShareStatus("failed");
    }
  }

  function ActionTile({
    icon: Icon,
    label,
    disabled,
    active,
    onClick,
  }: {
    icon: LucideIcon;
    label: string;
    disabled?: boolean;
    active?: boolean;
    onClick: () => void;
  }) {
    return (
      <button
        type="button"
        className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-center text-[0.7rem] font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
        disabled={disabled}
        onClick={onClick}
      >
        <Icon className={cn("h-4 w-4", active && "fill-primary text-primary")} />
        <span>{label}</span>
      </button>
    );
  }

  function ActionRow({
    icon: Icon,
    label,
    destructive,
    disabled,
    onClick,
  }: {
    icon: LucideIcon;
    label: string;
    destructive?: boolean;
    disabled?: boolean;
    onClick: () => void;
  }) {
    return (
      <button
        type="button"
        className={cn(
          "rj-menu-row w-full text-left disabled:cursor-not-allowed disabled:opacity-50",
          destructive && "text-destructive hover:text-destructive",
        )}
        disabled={disabled}
        onClick={onClick}
      >
        <Icon className="h-4 w-4" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <div className={cn("relative flex items-center gap-1", className)} onClick={(event) => event.stopPropagation()}>
      {isSavedEntry(entry) && (
        <Bookmark className="h-4 w-4 fill-primary text-primary" aria-label="Saved entry" />
      )}
      <Button
        ref={buttonRef}
        type="button"
        variant="ghost"
        size="icon-sm"
        className="h-7 w-7 text-muted-foreground hover:text-primary"
        aria-label="Entry actions"
        aria-expanded={open}
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((current) => {
            if (current) return false;
            setView("actions");
            setShareStatus("idle");
            return true;
          });
        }}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </Button>

      {open && createPortal(
        <div
          ref={menuRef}
          className="rj-add-menu fixed w-64"
          data-placement={menuPlacement}
          data-side={menuPlacement}
          style={{
            left: menuPosition?.left ?? 0,
            top: menuPosition?.top ?? 0,
            visibility: menuPosition ? "visible" : "hidden",
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {view === "info" ? (
            <div className="space-y-3 p-1">
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-medium hover:bg-muted"
                onClick={() => setView("actions")}
              >
                <ChevronLeft className="h-4 w-4" />
                Info
              </button>
              <div className="space-y-3 px-2 pb-2">
                <InfoField label="Entry date" value={formatJournalDate(entryDate(entry))} />
                {generatedSessionTime && <InfoField label="Time" value={generatedSessionTime} />}
                <InfoField label="Added" value={formatJournalDate(entry.createdAt)} />
                <InfoField label="Updated" value={formatJournalDate(entry.updatedAt)} />
                {entryPage(entry) && <InfoField label="Page" value={entryPage(entry)} />}
                {isBookJournalEntryRecordEntry(entry) && entry.relatedBookTitle && (
                  <InfoField label="Book" value={entry.relatedBookTitle} />
                )}
                {entryTags.length > 0 && (
                  <div>
                    <p className="text-[0.65rem] font-medium uppercase text-muted-foreground">Tags</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {entryTags.map((tag) => (
                        <JournalEntryTagLink key={tag} tag={tag} entityType={entry.entityType} badge onClick={() => setOpen(false)} />
                      ))}
                    </div>
                  </div>
                )}
                <InfoField label="Type" value={getJournalEntryTypeLabel(entry)} />
                {((isManualEntry(entry) && !isReplyEntry(entry)) || isGeneratedBookEntry(entry)) && (
                  <InfoField label="Attached notes" value={String(attachedCount)} />
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-0.5 border-b border-border/70 pb-2">
                <ActionTile
                  icon={StickyNotePlus}
                  label="Add note"
                  disabled={!canReply || busy}
                  onClick={() => onReply && runAction(() => onReply(entry, buttonRef.current))}
                />
                <ActionTile
                  icon={Bookmark}
                  label={isSavedEntry(entry) ? "Saved" : "Unsaved"}
                  active={isSavedEntry(entry)}
                  disabled={!canSave || busy}
                  onClick={() => onToggleSaved && runAction(() => onToggleSaved(entry))}
                />
                <ActionTile
                  icon={Share2}
                  label={shareStatus === "copied" ? "Copied" : shareStatus === "failed" ? "Failed" : "Share"}
                  onClick={() => void shareEntry()}
                />
              </div>
              <div className="pt-2">
                <ActionRow icon={Info} label="Info" onClick={() => setView("info")} />
                {canEdit && isManualEntry(entry) && onEdit && (
                  <ActionRow icon={Pencil} label="Edit" onClick={() => runAction(() => onEdit(entry, buttonRef.current))} />
                )}
                {canAttach && isManualEntry(entry) && onAttach && (
                  <ActionRow icon={StickyNotes} label="Attach" onClick={() => runAction(() => onAttach(entry))} />
                )}
                {canUnattach && isManualEntry(entry) && onUnattach && (
                  <ActionRow icon={StickyNoteOff} label="Unattach" onClick={() => runAction(() => onUnattach(entry))} />
                )}
                {onToggleHidden && (
                  <ActionRow
                    icon={isHidden ? Eye : EyeOff}
                    label={isHidden ? "Show" : "Hide"}
                    disabled={busy}
                    onClick={() => runAction(() => onToggleHidden(entry))}
                  />
                )}
                {canDelete && isManualEntry(entry) && onDelete && (
                  <>
                    <div className="my-2 border-t border-border/70" />
                    <ActionRow
                      icon={Trash2}
                      label="Delete"
                      destructive
                      disabled={busy}
                      onClick={() => runAction(() => onDelete(entry))}
                    />
                  </>
                )}
              </div>
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

function TimelineTopActions({
  entry,
  busy,
  isHidden,
  attachedCount = 0,
  onToggleSaved,
  onReply,
  onAttach,
  onUnattach,
  onToggleHidden,
  onEdit,
  onDelete,
  allowAttach = true,
}: {
  entry: ManualJournalTimelineEntry;
  busy: boolean;
  isHidden: boolean;
  attachedCount?: number;
  onToggleSaved: (entry: JournalTimelineEntry) => void;
  onReply?: JournalReplyHandler;
  onAttach: (entry: ManualJournalTimelineEntry) => void;
  onUnattach: (entry: ManualJournalTimelineEntry) => void;
  onToggleHidden: (entry: JournalTimelineEntry) => void;
  onEdit: JournalEditHandler;
  onDelete: (entry: ManualJournalTimelineEntry) => void;
  allowAttach?: boolean;
}) {
  return (
    <div className="absolute right-3 top-3 z-10 flex items-center gap-1">
      <JournalEntryActionsMenu
        entry={entry}
        busy={busy}
        isHidden={isHidden}
        attachedCount={attachedCount}
        onToggleSaved={onToggleSaved}
        onReply={onReply}
        onAttach={onAttach}
        onUnattach={onUnattach}
        onToggleHidden={onToggleHidden}
        onEdit={onEdit}
        onDelete={onDelete}
        allowAttach={allowAttach}
      />
    </div>
  );
}

function TimelineDateLabel({ entry }: { entry: JournalTimelineEntry }) {
  const { day, month, year } = formatTimelineDateParts(entryDate(entry));
  return (
    <div className="pt-1 text-center leading-tight">
      <p className="text-sm font-semibold tracking-wide text-foreground">{day}. {month}</p>
      <p className="text-sm tracking-[0.18em] text-muted-foreground">{year}</p>
    </div>
  );
}

function JournalNoteEntry({
  entry,
  busy,
  isHidden,
  onToggleSaved,
  onReply,
  onAttach,
  onUnattach,
  onToggleHidden,
  onEdit,
  onDelete,
  allowReply,
  allowAttach = true,
  attachedCount = 0,
}: {
  entry: ManualJournalTimelineEntry;
  busy: boolean;
  isHidden: boolean;
  onToggleSaved: (entry: JournalTimelineEntry) => void;
  onReply: JournalReplyHandler;
  onAttach: (entry: ManualJournalTimelineEntry) => void;
  onUnattach: (entry: ManualJournalTimelineEntry) => void;
  onToggleHidden: (entry: JournalTimelineEntry) => void;
  onEdit: JournalEditHandler;
  onDelete: (entry: ManualJournalTimelineEntry) => void;
  allowReply: boolean;
  allowAttach?: boolean;
  attachedCount?: number;
}) {
  const note = getManualNote(entry);

  return (
    <article className="relative pl-8">
      <div className={cn(
        "absolute left-0 top-1 flex h-5 w-5 items-center justify-center rounded-full border bg-background",
        isRelatedBookEntry(entry) ? "text-muted-foreground" : "text-note",
      )}>
        <StickyNote className="h-3 w-3" aria-hidden="true" />
      </div>
      <div className={cn(
        "relative rounded-lg border bg-background p-4 pr-24 dark:bg-card",
        isEntityOwnedEntry(entry) && "border-note/40",
        isRelatedBookEntry(entry) && "bg-muted/20 opacity-90",
      )}>
        <TimelineTopActions
          entry={entry}
          busy={busy}
          isHidden={isHidden}
          attachedCount={attachedCount}
          onToggleSaved={onToggleSaved}
          onReply={allowReply ? onReply : undefined}
          onAttach={onAttach}
          onUnattach={onUnattach}
          onToggleHidden={onToggleHidden}
          onEdit={onEdit}
          onDelete={onDelete}
          allowAttach={allowAttach}
        />
        {displayEntryTitle(entry) && (
          <p className="mb-2 text-sm font-medium leading-snug">{displayEntryTitle(entry)}</p>
        )}
        <JournalEntryMediaContent
          markdown={note.content}
          media={getManualNoteMedia(entry)}
          className="text-sm leading-6 text-foreground"
          imageClassName="h-32 max-h-32"
          thumbnail
        />
        <TimelineTags entry={entry} />
      </div>
    </article>
  );
}

function JournalPassageEntry({
  entry,
  busy,
  isHidden,
  onToggleSaved,
  onReply,
  onAttach,
  onUnattach,
  onToggleHidden,
  onEdit,
  onDelete,
  allowReply,
  allowAttach = true,
  attachedCount = 0,
}: {
  entry: ManualJournalTimelineEntry;
  busy: boolean;
  isHidden: boolean;
  onToggleSaved: (entry: JournalTimelineEntry) => void;
  onReply: JournalReplyHandler;
  onAttach: (entry: ManualJournalTimelineEntry) => void;
  onUnattach: (entry: ManualJournalTimelineEntry) => void;
  onToggleHidden: (entry: JournalTimelineEntry) => void;
  onEdit: JournalEditHandler;
  onDelete: (entry: ManualJournalTimelineEntry) => void;
  allowReply: boolean;
  allowAttach?: boolean;
  attachedCount?: number;
}) {
  const note = getManualNote(entry);

  return (
    <article className="relative pl-8">
      <div className={cn(
        "absolute left-0 top-1 flex h-5 w-5 items-center justify-center rounded-full border bg-background",
        isRelatedBookEntry(entry)
          ? "border-muted-foreground/30 text-muted-foreground"
          : "border-note/30 text-note",
      )}>
        <Quote className="h-3 w-3" aria-hidden="true" />
      </div>
      <div className={cn(
        "relative rounded-lg border border-note/40 bg-background p-4 pr-24 dark:bg-card",
        isRelatedBookEntry(entry) && "border-border bg-muted/20 opacity-90",
      )}>
        <TimelineTopActions
          entry={entry}
          busy={busy}
          isHidden={isHidden}
          attachedCount={attachedCount}
          onToggleSaved={onToggleSaved}
          onReply={allowReply ? onReply : undefined}
          onAttach={onAttach}
          onUnattach={onUnattach}
          onToggleHidden={onToggleHidden}
          onEdit={onEdit}
          onDelete={onDelete}
          allowAttach={allowAttach}
        />
        <QuoteBlock
          attribution={
            note.attribution ? (
              <span className="font-serif italic">- {note.attribution}</span>
            ) : null
          }
        >
          <JournalEntryMediaContent
            markdown={note.content}
            media={getManualNoteMedia(entry)}
            className="text-base leading-7 text-foreground"
            imageClassName="h-32 max-h-32"
            thumbnail
          />
        </QuoteBlock>
        <TimelineTags entry={entry} />
      </div>
    </article>
  );
}

function JournalReviewEntry({
  entry,
  busy,
  isHidden,
  onToggleSaved,
  onReply,
  onAttach,
  onUnattach,
  onToggleHidden,
  onEdit,
  onDelete,
  allowReply,
  allowAttach = true,
  attachedCount = 0,
}: {
  entry: ManualJournalTimelineEntry;
  busy: boolean;
  isHidden: boolean;
  onToggleSaved: (entry: JournalTimelineEntry) => void;
  onReply: JournalReplyHandler;
  onAttach: (entry: ManualJournalTimelineEntry) => void;
  onUnattach: (entry: ManualJournalTimelineEntry) => void;
  onToggleHidden: (entry: JournalTimelineEntry) => void;
  onEdit: JournalEditHandler;
  onDelete: (entry: ManualJournalTimelineEntry) => void;
  allowReply: boolean;
  allowAttach?: boolean;
  attachedCount?: number;
}) {
  const note = getManualNote(entry);

  return (
    <article className="relative pl-8">
      <div className="absolute left-0 top-1 flex h-5 w-5 items-center justify-center rounded-full border bg-background text-insight">
        <MessageSquareText className="h-3 w-3" aria-hidden="true" />
      </div>
      <div className={cn(
        "relative rounded-lg border bg-background p-4 pr-24 dark:bg-card",
        isRelatedBookEntry(entry) && "bg-muted/20 opacity-90",
      )}>
        <TimelineTopActions
          entry={entry}
          busy={busy}
          isHidden={isHidden}
          attachedCount={attachedCount}
          onToggleSaved={onToggleSaved}
          onReply={allowReply ? onReply : undefined}
          onAttach={onAttach}
          onUnattach={onUnattach}
          onToggleHidden={onToggleHidden}
          onEdit={onEdit}
          onDelete={onDelete}
          allowAttach={allowAttach}
        />
        {displayEntryTitle(entry) && (
          <p className="mb-2 text-sm font-medium leading-snug">{displayEntryTitle(entry)}</p>
        )}
        <JournalEntryMediaContent
          markdown={note.content}
          media={getManualNoteMedia(entry)}
          className="text-sm leading-6 text-foreground"
          imageClassName="h-32 max-h-32"
          thumbnail
        />
        <TimelineTags entry={entry} />
      </div>
    </article>
  );
}

function getAutomaticEventIcon(entry: GeneratedBookJournalEntry): LucideIcon {
  if (entry.type === "started_reading") return Flag;
  if (entry.type === "finished_reading") return CheckCircle2;
  if (entry.type === "rating_added") return Star;
  if (entry.type === "reading_progress_milestone") return TrendingUp;
  return Clock;
}

function getTimelineMarkerIcon(entry: JournalTimelineEntry): LucideIcon {
  if (isReplyEntry(entry)) return Reply;
  if (isGeneratedBookEntry(entry)) return getAutomaticEventIcon(entry);
  if (entry.type === "passage") return Quote;
  if (entry.type === "review") return MessageSquareText;
  return StickyNote;
}

function getTimelineMarkerClassName(entry: JournalTimelineEntry): string {
  if (isReplyEntry(entry)) return "border-muted-foreground/30 bg-background text-muted-foreground";
  if (isGeneratedBookEntry(entry)) return "border-muted-foreground/30 bg-muted text-muted-foreground";
  if (isRelatedBookEntry(entry)) return "border-muted-foreground/30 bg-background text-muted-foreground";
  if (entry.type === "review") return "bg-background text-insight";
  return "border-note/30 bg-background text-note";
}

function formatAutomaticEventDetails(entry: GeneratedBookJournalEntry): string | null {
  const details: string[] = [];
  const { metadata } = entry;

  if (entry.description) details.push(entry.description);
  if (typeof metadata?.progressPercent === "number") details.push(`${metadata.progressPercent}%`);
  if (typeof metadata?.currentPage === "number") {
    details.push(
      metadata.totalPages
        ? `page ${metadata.currentPage} of ${metadata.totalPages}`
        : `page ${metadata.currentPage}`,
    );
  }

  return details.length > 0 ? details.join(" · ") : null;
}

function RatingStars({ rating }: { rating: number }) {
  const normalizedRating = Math.min(5, Math.max(0, Math.round(rating)));

  return (
    <div className="flex items-center gap-1" aria-label={`${normalizedRating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          className={cn(
            "h-4 w-4",
            index < normalizedRating
              ? "fill-favorite text-favorite"
              : "fill-transparent text-muted-foreground/40",
          )}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

function countSessionDays(sessions: GeneratedSession[]): number {
  return new Set(sessions.map((session) => session.loggedAt.slice(0, 10))).size;
}

function formatReadingSessionDescription(sessionCount: number, dayCount: number, readingMinutes: number): string {
  const base = `${sessionCount} ${sessionCount === 1 ? "session" : "sessions"} over ${dayCount} ${dayCount === 1 ? "day" : "days"}`;
  return readingMinutes > 0 ? `${base} · ${readingMinutes} min total` : base;
}

function formatGeneratedSessionTime(entry: GeneratedBookJournalEntry): string | null {
  if (entry.type !== "reading_session") return null;
  const sessions = [...(entry.metadata?.sessions ?? [])].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));

  if (sessions.length === 0) return formatJournalTime(entry.createdAt);
  if (sessions.length === 1) return formatJournalTime(sessions[0].loggedAt);

  const firstSession = sessions[0];
  const finalSession = sessions[sessions.length - 1];
  const firstTime = formatJournalTime(firstSession.loggedAt);
  const finalTime = formatJournalTime(finalSession.loggedAt);

  return firstTime === finalTime ? firstTime : `${firstTime} - ${finalTime}`;
}

function createGeneratedSessionEntryFromSessions(
  sourceEntry: GeneratedBookJournalEntry,
  sessions: GeneratedSession[],
): GeneratedBookJournalEntry {
  const sortedSessions = [...sessions].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
  const finalSession = sortedSessions[sortedSessions.length - 1];
  const sessionCount = sortedSessions.length;
  const readingMinutes = sortedSessions.reduce((total, session) => total + Math.max(0, session.readingMinutes ?? 0), 0);
  const isSingleSession = sessionCount === 1;
  const dateKeys = sortedSessions.map((session) => session.loggedAt.slice(0, 10));

  return {
    ...sourceEntry,
    id: isSingleSession
      ? `generated:book:${sourceEntry.entityId}:reading-session:${finalSession.id}`
      : `${sourceEntry.id}:split:${dateKeys[0]}:${dateKeys[dateKeys.length - 1]}`,
    sourceId: isSingleSession
      ? `reading_log:${finalSession.id}`
      : `${sourceEntry.sourceId}:split:${dateKeys[0]}:${dateKeys[dateKeys.length - 1]}`,
    createdAt: finalSession.loggedAt,
    label: isSingleSession ? "Reading session" : "Reading sessions",
    description: formatReadingSessionDescription(sessionCount, countSessionDays(sortedSessions), readingMinutes),
    metadata: {
      ...sourceEntry.metadata,
      currentPage: finalSession.currentPage,
      readingMinutes,
      sessionCount,
      sessions: sortedSessions,
    },
  };
}

function splitGeneratedReadingSessionEntry(
  entry: GeneratedBookJournalEntry,
  uncompressedReadingLogIds: Set<string>,
): GeneratedBookJournalEntry[] {
  const sessions = entry.metadata?.sessions ?? [];
  if (entry.type !== "reading_session" || sessions.length <= 1 || !sessions.some((session) => uncompressedReadingLogIds.has(session.id))) {
    return [entry];
  }

  const chunks: GeneratedSession[][] = [];
  sessions
    .slice()
    .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))
    .forEach((session) => {
      if (uncompressedReadingLogIds.has(session.id)) {
        chunks.push([session]);
        return;
      }

      const previousChunk = chunks[chunks.length - 1];
      const previousSession = previousChunk?.[previousChunk.length - 1];
      if (!previousChunk || (previousSession && uncompressedReadingLogIds.has(previousSession.id))) {
        chunks.push([session]);
        return;
      }

      previousChunk.push(session);
    });

  return chunks.map((chunk) => createGeneratedSessionEntryFromSessions(entry, chunk));
}

function GeneratedBookEventEntry({
  entry,
  busy,
  isHidden,
  attachedCount = 0,
  onReply,
  onToggleHidden,
  allowReply = true,
}: {
  entry: GeneratedBookJournalEntry;
  busy: boolean;
  isHidden: boolean;
  attachedCount?: number;
  onReply: JournalReplyHandler;
  onToggleHidden: (entry: JournalTimelineEntry) => void;
  allowReply?: boolean;
}) {
  const Icon = getAutomaticEventIcon(entry);
  const details = formatAutomaticEventDetails(entry);
  const rating = entry.type === "rating_added" ? entry.metadata?.rating : undefined;

  return (
    <article className="relative pl-8">
      <div className="absolute left-0 top-1 flex h-5 w-5 items-center justify-center rounded-full border border-muted-foreground/30 bg-muted text-muted-foreground">
        <Icon className="h-3 w-3" aria-hidden="true" />
      </div>
      <div className="relative rounded-lg border border-dashed bg-muted/25 p-4 pr-14">
        <div className="absolute right-3 top-3 z-10">
          <JournalEntryActionsMenu
            entry={entry}
            busy={busy}
            isHidden={isHidden}
            attachedCount={attachedCount}
            onReply={allowReply ? onReply : undefined}
            onToggleHidden={onToggleHidden}
          />
        </div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <p className="text-sm font-medium leading-snug">{entry.label}</p>
            {typeof rating === "number" && <RatingStars rating={rating} />}
            {details && <p className="text-sm text-muted-foreground">{details}</p>}
          </div>
        </div>
      </div>
    </article>
  );
}

function JournalTimelineItem({
  entry,
  busy,
  isHidden,
  onToggleSaved,
  onReply,
  onAttach,
  onUnattach,
  onToggleHidden,
  onEdit,
  onDelete,
  attachedCount = 0,
  allowReply = true,
  allowAttach = true,
}: {
  entry: JournalTimelineEntry;
  busy: boolean;
  isHidden: boolean;
  onToggleSaved: (entry: JournalTimelineEntry) => void;
  onReply: JournalReplyHandler;
  onAttach: (entry: ManualJournalTimelineEntry) => void;
  onUnattach: (entry: ManualJournalTimelineEntry) => void;
  onToggleHidden: (entry: JournalTimelineEntry) => void;
  onEdit: JournalEditHandler;
  onDelete: (entry: ManualJournalTimelineEntry) => void;
  attachedCount?: number;
  allowReply?: boolean;
  allowAttach?: boolean;
}) {
  if (isGeneratedBookEntry(entry)) return <GeneratedBookEventEntry entry={entry} busy={busy} isHidden={isHidden} attachedCount={attachedCount} onReply={onReply} onToggleHidden={onToggleHidden} allowReply={allowReply} />;
  if (entry.type === "passage") {
    return <JournalPassageEntry entry={entry} busy={busy} isHidden={isHidden} onToggleSaved={onToggleSaved} onReply={onReply} onAttach={onAttach} onUnattach={onUnattach} onToggleHidden={onToggleHidden} onEdit={onEdit} onDelete={onDelete} allowReply={allowReply} allowAttach={allowAttach} attachedCount={attachedCount} />;
  }
  if (entry.type === "review") return <JournalReviewEntry entry={entry} busy={busy} isHidden={isHidden} onToggleSaved={onToggleSaved} onReply={onReply} onAttach={onAttach} onUnattach={onUnattach} onToggleHidden={onToggleHidden} onEdit={onEdit} onDelete={onDelete} allowReply={allowReply} allowAttach={allowAttach} attachedCount={attachedCount} />;
  if (isThoughtJournalEntry(entry)) return <JournalNoteEntry entry={entry} busy={busy} isHidden={isHidden} onToggleSaved={onToggleSaved} onReply={onReply} onAttach={onAttach} onUnattach={onUnattach} onToggleHidden={onToggleHidden} onEdit={onEdit} onDelete={onDelete} allowReply={allowReply} allowAttach={allowAttach} attachedCount={attachedCount} />;
  return null;
}

function TimelineRow({
  entry,
  index,
  total,
  busy,
  isHidden,
  attachedCount = 0,
  onToggleSaved,
  onReply,
  onAttach,
  onUnattach,
  onToggleHidden,
  onEdit,
  onDelete,
  parentContextLabel,
  allowAttach = true,
  showConnector = true,
}: {
  entry: JournalTimelineEntry;
  index: number;
  total: number;
  busy: boolean;
  isHidden: boolean;
  attachedCount?: number;
  onToggleSaved: (entry: JournalTimelineEntry) => void;
  onReply: JournalReplyHandler;
  onAttach: (entry: ManualJournalTimelineEntry) => void;
  onUnattach: (entry: ManualJournalTimelineEntry) => void;
  onToggleHidden: (entry: JournalTimelineEntry) => void;
  onEdit: JournalEditHandler;
  onDelete: (entry: ManualJournalTimelineEntry) => void;
  parentContextLabel?: string | null;
  allowAttach?: boolean;
  showConnector?: boolean;
}) {
  const MarkerIcon = getTimelineMarkerIcon(entry);

  return (
    <div className="grid grid-cols-[1.5rem_5.5rem_minmax(0,1fr)] gap-3">
      <div
        className={cn(
          "relative flex justify-center pt-1",
          showConnector && index < total - 1 &&
            "before:absolute before:left-1/2 before:top-6 before:-bottom-4 before:w-px before:-translate-x-1/2 before:bg-border",
        )}
      >
        <span className={cn(
          "relative z-10 flex h-5 w-5 items-center justify-center rounded-full border",
          getTimelineMarkerClassName(entry),
        )}>
          <MarkerIcon className="h-3 w-3" aria-hidden="true" />
        </span>
      </div>
      <TimelineDateLabel entry={entry} />
      <div className="relative [&>article]:pl-0 [&>article>div:first-child]:hidden">
        {parentContextLabel && (
          <p className="mb-2 text-xs text-muted-foreground">with {parentContextLabel}</p>
        )}
        <JournalTimelineItem
          entry={entry}
          busy={busy}
          isHidden={isHidden}
          attachedCount={attachedCount}
          onToggleSaved={onToggleSaved}
          onReply={onReply}
          onAttach={onAttach}
          onUnattach={onUnattach}
          onToggleHidden={onToggleHidden}
          onEdit={onEdit}
          onDelete={onDelete}
          allowAttach={allowAttach}
        />
      </div>
    </div>
  );
}

function TimelineReplyRow({
  entry,
  busy,
  isHidden,
  onToggleSaved,
  onAttach,
  onUnattach,
  onToggleHidden,
  onEdit,
  onDelete,
}: {
  entry: ManualJournalTimelineEntry;
  busy: boolean;
  isHidden: boolean;
  onToggleSaved: (entry: JournalTimelineEntry) => void;
  onAttach: (entry: ManualJournalTimelineEntry) => void;
  onUnattach: (entry: ManualJournalTimelineEntry) => void;
  onToggleHidden: (entry: JournalTimelineEntry) => void;
  onEdit: JournalEditHandler;
  onDelete: (entry: ManualJournalTimelineEntry) => void;
}) {
  return (
    <div className="grid grid-cols-[1.5rem_5.5rem_minmax(0,1fr)] gap-3">
      <div aria-hidden="true" />
      <div aria-hidden="true" />
      <div className="relative pl-10 [&>article]:pl-0 [&>article>div:first-child]:hidden">
        <CornerDownRight className="absolute left-0 top-4 h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <JournalTimelineItem
          entry={entry}
          busy={busy}
          isHidden={isHidden}
          onToggleSaved={onToggleSaved}
          onReply={() => undefined}
          onAttach={onAttach}
          onUnattach={onUnattach}
          onToggleHidden={onToggleHidden}
          onEdit={onEdit}
          onDelete={onDelete}
          allowReply={false}
        />
      </div>
    </div>
  );
}

function ListJournalEntry({
  entry,
  busy,
  isHidden,
  attachedCount = 0,
  backlinks = [],
  onToggleSaved,
  onReply,
  onAttach,
  onUnattach,
  onToggleHidden,
  onEdit,
  onDelete,
  onRead,
  entityPreview,
  parentContextLabel,
  allowAttach = true,
  indented = false,
}: {
  entry: ManualJournalTimelineEntry;
  busy: boolean;
  isHidden: boolean;
  attachedCount?: number;
  backlinks?: JournalBacklink[];
  onToggleSaved: (entry: JournalTimelineEntry) => void;
  onReply?: JournalReplyHandler;
  onAttach: (entry: ManualJournalTimelineEntry) => void;
  onUnattach: (entry: ManualJournalTimelineEntry) => void;
  onToggleHidden: (entry: JournalTimelineEntry) => void;
  onEdit: JournalEditHandler;
  onDelete: (entry: ManualJournalTimelineEntry) => void;
  onRead: (trigger: HTMLButtonElement) => void;
  entityPreview?: JournalEntryEntityPreview;
  parentContextLabel?: string | null;
  allowAttach?: boolean;
  indented?: boolean;
}) {
  const actions = (
    <JournalEntryActionsMenu
      entry={entry}
      busy={busy}
      isHidden={isHidden}
      attachedCount={attachedCount}
      onToggleSaved={onToggleSaved}
      onReply={onReply}
      onAttach={onAttach}
      onUnattach={onUnattach}
      onToggleHidden={onToggleHidden}
      onEdit={onEdit}
      onDelete={onDelete}
      allowAttach={allowAttach}
      className="z-[2] shrink-0"
    />
  );

  return (
    <article
      className={cn(
        "group/notebook relative min-w-0 rounded-xl bg-card p-4",
        indented && "ml-6",
      )}
    >
      <JournalEntryReadButton date={entryDate(entry)} onRead={onRead} />
      {!entityPreview && (
        <div className="absolute right-3 top-3 z-10 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover/notebook:opacity-100 sm:group-focus-within/notebook:opacity-100">
          {actions}
        </div>
      )}
      <div className={cn(
        "min-w-0 break-words",
        entityPreview ? "min-h-[4.5rem] pl-[calc(var(--journal-thumbnail-width)+0.75rem)] sm:min-h-[5.25rem]" : "pr-16",
        entityPreview && (entry.entityType === "Series"
          ? "[--journal-thumbnail-width:4rem] sm:[--journal-thumbnail-width:4.5rem]"
          : "[--journal-thumbnail-width:3rem] sm:[--journal-thumbnail-width:3.5rem]"),
      )}>
        {entityPreview && (
          <div className="relative flex min-w-0 items-center justify-between gap-1">
            <MetadataLink to={entityPreview.href} className="z-[2] min-w-0 break-words text-sm font-semibold">
              <div aria-hidden="true" className="absolute top-0 right-full mr-3 w-(--journal-thumbnail-width)">
                {entityPreview.thumbnail}
              </div>
              {entityPreview.title}
            </MetadataLink>
            {actions}
          </div>
        )}
        <JournalEntryDate date={entryDate(entry)} />
        <NotebookEntryContent entry={entry} compact />
        <NotebookEntryMeta entry={entry} parentContextLabel={parentContextLabel} />
        <JournalEntryBacklinks backlinks={backlinks} />
      </div>
    </article>
  );
}

function JournalEntryBacklinks({ backlinks }: { backlinks: JournalBacklink[] }) {
  if (backlinks.length === 0) return null;

  return (
    <section className="mt-4 border-l border-border/70 pl-3">
      <p className="text-xs font-medium text-muted-foreground">Referenced by</p>
      <div className="mt-2 space-y-2">
        {backlinks.map((backlink) => (
          <Link
            key={backlink.publicId}
            to={backlink.href}
            className="journal-backlink relative z-[2] block rounded-md py-1 text-sm"
          >
            <span className="flex min-w-0 items-center gap-1.5 font-medium">
              <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{entryTitle(backlink.entry)}</span>
            </span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
              {formatJournalDate(entryDate(backlink.entry))}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function NotebookEntryContent({
  entry,
  compact = false,
  textClassName = "text-sm leading-6",
}: {
  entry: ManualJournalTimelineEntry;
  compact?: boolean;
  textClassName?: string;
}) {
  const note = getManualNote(entry);
  const title = displayEntryTitle(entry);
  const media = getManualNoteMedia(entry);
  const content = compact ? (
    <>
      <JournalEntryExcerpt markdown={note.content} quote={entry.type === "passage"} />
      {media.length > 0 && (
        <JournalEntryMediaContent
          markdown=""
          media={media}
          thumbnail
          interactiveMedia={false}
          visibleMediaLimit={1}
          className="mt-3"
          imageClassName="h-20 rounded object-cover"
          captionClassName="line-clamp-1 text-xs"
        />
      )}
    </>
  ) : (
    <JournalEntryMediaContent
      markdown={note.content}
      media={media}
      className={textClassName}
      imageClassName="max-h-96"
    />
  );

  if (entry.type === "passage") {
    return (
      <QuoteBlock
        attribution={note.attribution ? <span className="font-serif italic">- {note.attribution}</span> : null}
        attributionClassName={compact ? "text-xs" : undefined}
        markClassName={cn("text-muted-foreground/40", compact && "text-2xl")}
      >
        {content}
      </QuoteBlock>
    );
  }

  return (
    <div className="space-y-2">
      {title && <p className={cn("font-medium", textClassName)}>{title}</p>}
      {content}
      {entry.type === "review" && note.attribution && (
        <p className="font-serif text-xs italic text-muted-foreground">- {note.attribution}</p>
      )}
    </div>
  );
}

function NotebookEntryMeta({ entry, parentContextLabel, onTagClick }: {
  entry: JournalTimelineEntry;
  parentContextLabel?: string | null;
  onTagClick?: () => void;
}) {
  const note = isManualEntry(entry) ? getManualNote(entry) : null;
  const details = [
    parentContextLabel ? `with ${parentContextLabel}` : null,
    isBookJournalEntryRecordEntry(entry) && entry.relatedBookTitle && entry.relatedContext ? entry.relatedBookTitle : null,
  ].filter((detail): detail is string => Boolean(detail));
  const tags = note ? visibleJournalTags(normalizeJournalTags(note.tags)) : [];

  if (details.length === 0 && tags.length === 0) return null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-5 text-muted-foreground">
      {details.length > 0 && <span>{details.join(" · ")}</span>}
      {tags.map((tag) => (
        <JournalEntryTagLink key={tag} tag={tag} entityType={entry.entityType} onClick={onTagClick} />
      ))}
    </div>
  );
}

function groupJournalEntriesByDate(entries: JournalTimelineEntry[]): Array<{ dateKey: string; entries: JournalTimelineEntry[] }> {
  const groups = new Map<string, JournalTimelineEntry[]>();

  entries.forEach((entry) => {
    const dateKey = entryDate(entry).slice(0, 10);
    groups.set(dateKey, [...(groups.get(dateKey) ?? []), entry]);
  });

  return [...groups.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([dateKey, groupedEntries]) => ({ dateKey, entries: groupedEntries }));
}

function replaceManualEntryRecord(
  entry: JournalTimelineEntry,
  note: ManualJournalEntryRecord,
): JournalTimelineEntry {
  if (!isManualEntry(entry)) return entry;
  const updated = manualRecordToJournalEntry(note);
  if (isBookJournalEntryRecordEntry(entry) && isBookJournalEntryRecordEntry(updated) && entry.bookJournalEntry.book_id === updated.bookJournalEntry.book_id) {
    return {
      ...updated,
      id: entry.id,
      entityType: entry.entityType,
      entityId: entry.entityId,
      relatedBookTitle: entry.relatedBookTitle,
      relatedContext: entry.relatedContext,
    };
  }
  return updated;
}

function entryTitle(entry: JournalTimelineEntry): string {
  return isGeneratedBookEntry(entry) ? entry.label : getJournalEntryTypeLabel(entry);
}

function entryDate(entry: JournalTimelineEntry): string {
  return isManualEntry(entry) ? getManualNote(entry).entry_date : entry.createdAt;
}

function entryPage(entry: JournalTimelineEntry): string | null {
  if (isManualEntry(entry)) return formatManualPage(getManualNote(entry));
  if (isGeneratedBookEntry(entry) && typeof entry.metadata?.currentPage === "number") {
    return entry.metadata.totalPages
      ? `page ${entry.metadata.currentPage} of ${entry.metadata.totalPages}`
      : `page ${entry.metadata.currentPage}`;
  }
  return null;
}

function journalEntryElementId(entryId: string): string {
  return `journal-entry-${entryId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function getEntryVisibilityInput(entry: JournalTimelineEntry) {
  return {
    entityType: entry.entityType,
    entityId: entry.entityId,
    source: entry.source,
    sourceId: entry.sourceId,
  };
}

function getManualEntryDialogEntity(
  entry: ManualJournalTimelineEntry,
): { type: JournalScopeType; id: string } {
  if (isBookJournalEntryRecordEntry(entry)) return { type: "Book", id: entry.bookJournalEntry.book_id };
  if (isSeriesJournalEntryRecordEntry(entry)) return { type: "Series", id: entry.seriesJournalEntry.series_id };
  if (isAuthorJournalEntryRecordEntry(entry)) return { type: "Author", id: entry.authorJournalEntry.author_id };
  return { type: "Standalone", id: "" };
}

function manualRecordToJournalEntry(
  note: ManualJournalEntryRecord,
): ManualJournalTimelineEntry {
  if ("book_id" in note) return bookJournalEntryToJournalEntry(note);
  if ("series_id" in note) return seriesJournalEntryToJournalEntry(note);
  if ("author_id" in note) return authorJournalEntryToJournalEntry(note);
  return standaloneJournalEntryToJournalEntry(note);
}


function getGeneratedTargetPage(target: GeneratedNoteTarget): number | null {
  return target.session?.currentPage ?? target.entry.metadata?.currentPage ?? null;
}

function getGeneratedTargetDate(target: GeneratedNoteTarget): string {
  return (target.session?.loggedAt ?? target.entry.createdAt).slice(0, 10);
}

function formatGeneratedSessionOption(session: GeneratedSession): string {
  const date = formatJournalDate(session.loggedAt);
  const time = formatJournalTime(session.loggedAt);
  const duration = session.readingMinutes ? ` · ${session.readingMinutes} min` : "";
  return `${date} · ${time}${duration} · page ${session.currentPage}`;
}

function SessionTargetSelector({
  id,
  sessions,
  selectedSessionId,
  onSelectedSessionIdChange,
}: {
  id: string;
  sessions: GeneratedSession[];
  selectedSessionId: string;
  onSelectedSessionIdChange: (sessionId: string) => void;
}) {
  if (sessions.length <= 1) return null;

  return (
    <div className="rounded-t-lg border border-b-0 bg-background px-4 py-3">
      <label className="text-xs font-medium uppercase text-muted-foreground" htmlFor={id}>
        Reading session
      </label>
      <Select value={selectedSessionId} onValueChange={onSelectedSessionIdChange}>
        <SelectTrigger id={id} className="mt-2">
          <SelectValue placeholder="Choose a reading session" />
        </SelectTrigger>
        <SelectContent>
          {sessions.map((session) => (
            <SelectItem key={session.id} value={session.id}>
              {formatGeneratedSessionOption(session)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function AddGeneratedNoteDialog({
  target,
  entryLinkTargets,
  onClose,
  onCloseAutoFocus,
  onSaved,
}: {
  target: GeneratedNoteTarget;
  entryLinkTargets: JournalLinkTarget[];
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
  onSaved: (target: GeneratedNoteTarget, note: ManualJournalEntryRecord) => void;
}) {
  const sessions = useMemo(
    () => [...(target.entry.metadata?.sessions ?? [])].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt)),
    [target.entry.metadata?.sessions],
  );
  const [selectedSessionId, setSelectedSessionId] = useState(target.session?.id ?? sessions[0]?.id ?? "");
  const selectedSession = sessions.find((session) => session.id === selectedSessionId) ?? target.session ?? sessions[0];
  const selectedTarget = selectedSession ? { entry: target.entry, session: selectedSession } : target;

  return (
    <AddJournalEntryDialog open attachedNote focusContent lockTarget
      onOpenChange={(open) => { if (!open) onClose(); }}
      onCloseAutoFocus={onCloseAutoFocus}
      entity={{ type: "Book", id: target.entry.entityId }}
      initialPageStart={getGeneratedTargetPage(selectedTarget)}
      initialNoteDate={getGeneratedTargetDate(selectedTarget)}
      systemTags={getGeneratedTargetTags(selectedTarget)}
      entryLinkTargets={entryLinkTargets}
      onSaved={(note) => onSaved(selectedTarget, note)}
      formIntro={target.entry.type === "reading_session" && (
        <SessionTargetSelector
          id={`note-session-${target.entry.id}`}
          sessions={sessions}
          selectedSessionId={selectedSession?.id ?? ""}
          onSelectedSessionIdChange={setSelectedSessionId}
        />
      )}
    />
  );
}

function EditJournalEntryDialog({
  entry,
  generatedParentEntry,
  entryLinkTargets,
  onClose,
  onCloseAutoFocus,
  onSaved,
}: {
  entry: ManualJournalTimelineEntry;
  generatedParentEntry?: GeneratedBookJournalEntry | null;
  entryLinkTargets: JournalLinkTarget[];
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
  onSaved: (note: ManualJournalEntryRecord) => void;
}) {
  const entity = getManualEntryDialogEntity(entry);
  const initialBookId = isBookJournalEntryRecordEntry(entry) ? entry.bookJournalEntry.book_id : "";
  const note = getManualNote(entry);
  const sessions = useMemo(
    () => [...(generatedParentEntry?.metadata?.sessions ?? [])].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt)),
    [generatedParentEntry?.metadata?.sessions],
  );
  const initialSessionId =
    getAttachedGeneratedNoteTags(entry)
      .map(getReadingLogSessionIdFromTag)
      .find((sessionId): sessionId is string => Boolean(sessionId)) ??
    sessions[0]?.id ??
    "";
  const [sessionIdOverride, setSessionIdOverride] = useState("");
  const selectedSessionId = sessionIdOverride || initialSessionId;
  const selectedSession = sessions.find((session) => session.id === selectedSessionId);
  const newTarget = generatedParentEntry && selectedSession && selectedSessionId !== initialSessionId
    ? { entry: generatedParentEntry, session: selectedSession }
    : null;

  return (
    <AddJournalEntryDialog
      open
      onOpenChange={(open) => !open && onClose()}
      onCloseAutoFocus={onCloseAutoFocus}
      initialBookId={initialBookId}
      entity={entity}
      initialEntry={note}
      lockTarget={isAttachedNote(entry)}
      initialPageStart={newTarget ? getGeneratedTargetPage(newTarget) : note.page_start}
      initialNoteDate={newTarget ? getGeneratedTargetDate(newTarget) : note.entry_date}
      preferInitialPageAndDate={Boolean(sessionIdOverride)}
      systemTags={newTarget ? getGeneratedTargetTags(newTarget) : undefined}
      replaceSystemTagPrefixes={newTarget ? [READING_LOG_NOTE_TAG_PREFIX] : undefined}
      entryLinkTargets={entryLinkTargets}
      onSaved={onSaved}
      formIntro={sessions.length > 1 && (
        <SessionTargetSelector
          id={`edit-note-session-${entry.id}`}
          sessions={sessions}
          selectedSessionId={selectedSession?.id ?? ""}
          onSelectedSessionIdChange={setSessionIdOverride}
        />
      )}
    />
  );
}

function InlineJournalEntryComposer({
  open,
  entity,
  initialBookId = "",
  initialTags = [],
  entryLinkTargets,
  onCancel,
  onSaved,
}: {
  open: boolean;
  entity: { type: "Book"; id: string } | { type: "Series"; id: string } | { type: "Author"; id: string };
  initialBookId?: string;
  initialTags?: string[];
  entryLinkTargets: JournalLinkTarget[];
  onCancel: () => void;
  onSaved: (note: ManualJournalEntryRecord) => void;
}) {
  const [shouldRender, setShouldRender] = useState(open);

  useEffect(() => {
    if (open) {
      setShouldRender(true);
      return;
    }

    const timeoutId = window.setTimeout(() => setShouldRender(false), 180);
    return () => window.clearTimeout(timeoutId);
  }, [open]);

  if (!open && !shouldRender) return null;

  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <JournalEntryForm
          active={open}
          variant="inline"
          autoFocus
          autoSave
          initialBookId={initialBookId}
          initialTags={initialTags}
          entity={entity}
          initialEntry={null}
          entryLinkTargets={entryLinkTargets}
          hideEntitySelector
          onCancel={onCancel}
          onSaved={(note) => {
            onSaved(note);
          }}
          onSubmitSaved={(note) => {
            onSaved(note);
            onCancel();
          }}
          onEditorBlur={(note) => {
            if (note) onSaved(note);
            onCancel();
          }}
        />
      </div>
    </div>
  );
}

function manualEntryFields(note: ManualJournalEntryRecord): BookJournalEntryRecordFieldsInput {
  return {
    label: note.label,
    attribution: note.attribution ?? undefined,
    content: note.content,
    tags: note.tags,
    pageStart: note.page_start,
    noteDate: note.entry_date,
    isFavorite: note.is_favorite,
  };
}

function saveManualEntryFields(entry: ManualJournalTimelineEntry, fields: BookJournalEntryRecordFieldsInput) {
  if (entry.source === "book_note") return updateBookJournalEntryRecord({ ...fields, noteId: entry.sourceId });
  if (entry.source === "series_note") return updateSeriesJournalEntryRecord({ ...fields, noteId: entry.sourceId });
  if (entry.source === "author_note") return updateAuthorJournalEntryRecord({ ...fields, noteId: entry.sourceId });
  return saveStandaloneJournalEntry(fields, { id: entry.sourceId, userId: entry.standaloneJournalEntry.user_id });
}

async function deleteManualEntry(entry: JournalTimelineEntry) {
  if (isBookJournalEntryRecordEntry(entry)) return deleteBookJournalEntryRecord(entry.bookJournalEntry.id);
  if (isSeriesJournalEntryRecordEntry(entry)) return deleteSeriesJournalEntryRecord(entry.seriesJournalEntry.id);
  if (isAuthorJournalEntryRecordEntry(entry)) return deleteAuthorJournalEntryRecord(entry.authorJournalEntry.id);
  if (entry.source === "standalone_note") return deleteStandaloneJournalEntry(entry.sourceId);
}

async function fetchRepliesForEntry(entry: ManualJournalTimelineEntry): Promise<ManualJournalTimelineEntry[]> {
  if (isBookJournalEntryRecordEntry(entry)) {
    return getBookJournalReplies(entry.bookJournalEntry.id).then((items) => items.map(bookJournalEntryToJournalEntry));
  }
  if (isSeriesJournalEntryRecordEntry(entry)) {
    return getSeriesJournalReplies(entry.seriesJournalEntry.id).then((items) => items.map(seriesJournalEntryToJournalEntry));
  }
  if (isAuthorJournalEntryRecordEntry(entry)) {
    return getAuthorJournalReplies(entry.sourceId).then((items) => items.map(authorJournalEntryToJournalEntry));
  }
  return getStandaloneJournalReplies(entry.sourceId).then((items) => items.map(standaloneJournalEntryToJournalEntry));
}

export default function JournalTimeline({
  entries,
  generatedReferenceEntries = [],
  emptyMessage = "No journal entries yet.",
  className,
  layout = "timeline",
  listView,
  renderListControls,
  sortMode = "entry-date",
  selectedEntryId = null,
  initialEntryLimit,
  previewMode,
  inlineComposer,
  onEntryUpdated,
  onEntryEdit,
  onEntryCreated,
  onEntryDeleted,
}: JournalTimelineProps) {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [readingEntry, setReadingEntry] = useState<JournalTimelineEntry | null>(null);
  const [readerOpen, setReaderOpen] = useState(false);
  const readerContentRef = useRef<HTMLDivElement>(null);
  const readerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [showAllEntries, setShowAllEntries] = useState(Boolean(selectedEntryId));
  const [editingEntry, setEditingEntry] = useState<ManualJournalTimelineEntry | null>(null);
  const editTriggerRef = useRef<HTMLButtonElement | null>(null);
  const noteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const savedGeneratedNotesRef = useRef(new Set<string>());
  const [composerParentEntry, setComposerParentEntry] = useState<ManualJournalTimelineEntry | null>(null);
  const [generatedComposerTarget, setGeneratedComposerTarget] = useState<GeneratedNoteTarget | null>(null);
  const [optimisticUncompressedReadingLogIds, setOptimisticUncompressedReadingLogIds] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteTarget | null>(null);
  const [pendingRelationshipAction, setPendingRelationshipAction] = useState<PendingRelationshipAction | null>(null);
  const [attachingEntry, setAttachingEntry] = useState<ManualJournalTimelineEntry | null>(null);
  const [attachingError, setAttachingError] = useState<string | null>(null);
  const [attachingBusyEntryId, setAttachingBusyEntryId] = useState<string | null>(null);
  const [timelineRepliesByParentId, setTimelineRepliesByParentId] = useState<Record<string, ManualJournalTimelineEntry[]>>({});
  const [repliesLoaded, setRepliesLoaded] = useState(false);
  const [globalJournalLinkEntries, setGlobalJournalLinkEntries] = useState<ManualJournalTimelineEntry[]>([]);
  const [hiddenEntries, setHiddenEntries] = useState<Set<string>>(new Set());
  const [visibilityLoaded, setVisibilityLoaded] = useState(false);
  const [hiddenSectionOpen, setHiddenSectionOpen] = useState(false);
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
  const [highlightedEntryId, setHighlightedEntryId] = useState<string | null>(null);
  const highlightTimeoutRef = useRef<number | null>(null);
  const consumedSelectedEntryIdRef = useRef<string | null>(null);
  const visibleEntriesRef = useRef<HTMLDivElement>(null);
  const visibleEntries = useMemo(() => entries, [entries]);
  const generatedPanelReferenceEntries = useMemo(() => {
    const generatedEntries = new Map<string, GeneratedBookJournalEntry>();

    [...generatedReferenceEntries, ...visibleEntries.filter(isGeneratedBookEntry)].forEach((entry) => {
      splitGeneratedReadingSessionEntry(entry, optimisticUncompressedReadingLogIds).forEach((splitEntry) => {
        generatedEntries.set(splitEntry.id, splitEntry);
      });
    });

    return sortJournalEntries([...generatedEntries.values()]);
  }, [generatedReferenceEntries, optimisticUncompressedReadingLogIds, visibleEntries]);
  const displayEntries = useMemo(() => {
    const expandedEntries: JournalTimelineEntry[] = [];
    visibleEntries.forEach((entry) => {
      if (isGeneratedBookEntry(entry)) {
        expandedEntries.push(...splitGeneratedReadingSessionEntry(entry, optimisticUncompressedReadingLogIds));
        return;
      }

      expandedEntries.push(entry);
    });

    return expandedEntries;
  }, [optimisticUncompressedReadingLogIds, visibleEntries]);
  const entityType = listView ? undefined : entries[0]?.entityType;
  const entityId = listView ? undefined : entries[0]?.entityId;
  const showAcrossEntities = Boolean(listView);

  useEffect(() => {
    if (!showAcrossEntities && !entityId) {
      setHiddenEntries(new Set());
      return;
    }

    let cancelled = false;
    fetchHiddenJournalEntries(entityType && entityId ? { type: entityType, id: entityId } : undefined)
      .then((data) => {
        if (!cancelled) setHiddenEntries(getHiddenJournalEntryKeys(data));
      })
      .catch(() => {
        if (!cancelled) setHiddenEntries(new Set());
      })
      .finally(() => {
        if (!cancelled) setVisibilityLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [entityId, entityType, showAcrossEntities, user?.id]);

  useEffect(() => {
    let cancelled = false;
    fetchAllJournalEntriesForLinking()
      .then((data) => {
        if (!cancelled) setGlobalJournalLinkEntries(data.filter(isManualEntry));
      })
      .catch(() => {
        if (!cancelled) setGlobalJournalLinkEntries([]);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const generatedAttachmentTagsInTimeline = useMemo(() => {
    const tags = new Set<string>();
    displayEntries.forEach((entry) => {
      if (!isGeneratedBookEntry(entry)) return;
      getGeneratedEntryNoteTags(entry).forEach((tag) => tags.add(tag));
    });
    return tags;
  }, [displayEntries]);

  const splitEntries = useMemo(() => {
    const visible: JournalTimelineEntry[] = [];
    const hidden: JournalTimelineEntry[] = [];
    displayEntries.forEach((entry) => {
      if (sortMode === "entry-date" && isReplyEntry(entry)) return;
      if (isAttachedGeneratedNote(entry) && getAttachedGeneratedNoteTags(entry).some((tag) => generatedAttachmentTagsInTimeline.has(tag))) return;
      const key = getJournalVisibilityKey(getEntryVisibilityInput(entry));
      if (hiddenEntries.has(key)) hidden.push(entry);
      else visible.push(entry);
    });
    return { visible, hidden };
  }, [displayEntries, generatedAttachmentTagsInTimeline, hiddenEntries, sortMode]);
  const matchesEntry = listView?.matchesEntry;
  const compareEntries = listView?.compareEntries;
  const hasListControls = Boolean(renderListControls);
  const tagFilterActive = listView?.tagFilterActive;
  const tagsLoading = !visibilityLoaded || !repliesLoaded;
  const tagOptions = useMemo(() => {
    if (!hasListControls || tagsLoading) return null;
    const tags = splitEntries.visible.filter(isManualEntry).flatMap((entry) => {
      const replies = timelineRepliesByParentId[entry.sourceId] ?? [];
      return [
        ...getJournalEntryTags(entry),
        ...replies
          .filter((reply) => !hiddenEntries.has(getJournalVisibilityKey(getEntryVisibilityInput(reply))))
          .flatMap(getJournalEntryTags),
      ];
    });
    return visibleJournalTags(tags).sort((a, b) => a.localeCompare(b));
  }, [hasListControls, tagsLoading, splitEntries.visible, timelineRepliesByParentId, hiddenEntries]);
  const listEntries = useMemo(() => {
    if (layout !== "list") return [];
    const matchingEntries = groupJournalEntriesByDate(splitEntries.visible).flatMap(group => group.entries)
      .filter(isManualEntry)
      .filter((entry) => {
        if (!matchesEntry || selectedEntryId === entry.sourceId || matchesEntry(entry)) return true;
        return timelineRepliesByParentId[entry.sourceId]?.some((reply) =>
          selectedEntryId === reply.sourceId ||
          (!hiddenEntries.has(getJournalVisibilityKey(getEntryVisibilityInput(reply))) && matchesEntry(reply))
        );
      });
    return compareEntries ? matchingEntries.sort(compareEntries) : matchingEntries;
  }, [layout, splitEntries.visible, matchesEntry, compareEntries, selectedEntryId, timelineRepliesByParentId, hiddenEntries]);
  const hiddenListEntries = useMemo(() => {
    if (tagFilterActive) return [];
    if (!listView) return splitEntries.hidden;
    const matchingEntries = splitEntries.hidden.filter(isManualEntry)
      .filter((entry) => !matchesEntry || matchesEntry(entry));
    return compareEntries ? matchingEntries.sort(compareEntries) : matchingEntries;
  }, [tagFilterActive, listView, splitEntries.hidden, matchesEntry, compareEntries]);
  const renderedListEntries = useMemo(() => (
    initialEntryLimit === undefined || showAllEntries || selectedEntryId
      ? listEntries
      : listEntries.slice(0, initialEntryLimit)
  ), [initialEntryLimit, listEntries, selectedEntryId, showAllEntries]);
  const entriesForReplies = layout === "list" && initialEntryLimit !== undefined ? renderedListEntries : visibleEntries;

  useEffect(() => {
    const parentEntries = entriesForReplies.filter((entry): entry is ManualJournalTimelineEntry => (
      isManualEntry(entry) && !isReplyEntry(entry)
    ));

    if (parentEntries.length === 0) {
      setTimelineRepliesByParentId({});
      setRepliesLoaded(true);
      return;
    }

    let cancelled = false;
    Promise.all(parentEntries.map((entry) => fetchRepliesForEntry(entry).then((replies) => [entry.sourceId, replies] as const)))
      .then((results) => {
        if (cancelled) return;
        setTimelineRepliesByParentId(Object.fromEntries(results));
      })
      .catch(() => {
        if (!cancelled) setTimelineRepliesByParentId({});
      })
      .finally(() => {
        if (!cancelled) setRepliesLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [entriesForReplies]);

  function isEntryHidden(entry: JournalTimelineEntry): boolean {
    return hiddenEntries.has(getJournalVisibilityKey(getEntryVisibilityInput(entry)));
  }
  const generatedAttachedNotesByTag = useMemo(() => {
    const groups = new Map<string, ManualJournalTimelineEntry[]>();

    visibleEntries.forEach((entry) => {
      if (!isAttachedGeneratedNote(entry)) return;
      getAttachedGeneratedNoteTags(entry).forEach((tag) => {
        groups.set(tag, [...(groups.get(tag) ?? []), entry]);
      });
    });

    return groups;
  }, [visibleEntries]);
  const journalLinkTargets = useMemo(() => {
    const targetsById = new Map<string, JournalLinkTarget>();
    const linkEntries = globalJournalLinkEntries.length > 0
      ? globalJournalLinkEntries
      : splitEntries.visible.filter(isManualEntry);

    linkEntries.forEach((entry) => {
      const target = journalEntryLinkTarget(entry);
      if (target) targetsById.set(entry.id, target);
    });
    Object.values(timelineRepliesByParentId).flat().forEach((entry) => {
      const target = journalEntryLinkTarget(entry);
      if (!isEntryHidden(entry) && target) targetsById.set(entry.id, target);
    });

    return [...targetsById.values()];
  }, [globalJournalLinkEntries, splitEntries.visible, timelineRepliesByParentId, hiddenEntries]);
  const journalLinkTargetsExcept = (entry: ManualJournalTimelineEntry): JournalLinkTarget[] =>
    journalLinkTargets.filter((target) => target.id !== entry.id);
  const backlinkEntries = useMemo(() => {
    const entriesByPublicId = new Map<string, ManualJournalTimelineEntry>();

    globalJournalLinkEntries.forEach((entry) => {
      const publicId = getJournalEntryPublicId(entry);
      if (publicId) entriesByPublicId.set(publicId, entry);
    });

    [
      ...splitEntries.visible.filter(isManualEntry),
      ...Object.values(timelineRepliesByParentId).flat().filter((entry) => !isEntryHidden(entry)),
    ].forEach((entry) => {
      const publicId = getJournalEntryPublicId(entry);
      if (publicId) entriesByPublicId.set(publicId, entry);
    });

    return [...entriesByPublicId.values()];
  }, [globalJournalLinkEntries, splitEntries.visible, timelineRepliesByParentId, hiddenEntries]);
  const backlinksByPublicId = useMemo(() => {
    const backlinks = new Map<string, JournalBacklink[]>();

    backlinkEntries.forEach((entry) => {
      const publicId = getJournalEntryPublicId(entry);
      if (!publicId) return;
      backlinks.set(publicId, buildJournalBacklinks(backlinkEntries, publicId));
    });

    return backlinks;
  }, [backlinkEntries]);

  const availableAttachTargets = useMemo(() => {
    if (!attachingEntry) return [];

    const entriesById = new Map<string, ManualJournalTimelineEntry>();
    displayEntries.forEach((entry) => {
      if (isManualEntry(entry)) entriesById.set(entry.id, entry);
    });
    Object.values(timelineRepliesByParentId).flat().forEach((entry) => {
      entriesById.set(entry.id, entry);
    });

    const currentParentId = getManualNote(attachingEntry).parent_entry_id;

    return [...entriesById.values()]
      .filter((entry) => {
        const note = getManualNote(entry);
        return (
          entry.id !== attachingEntry.id &&
          entry.sourceId !== currentParentId &&
          sameManualJournalSource(attachingEntry, entry) &&
          !note.parent_entry_id &&
          getAttachedGeneratedNoteTags(entry).length === 0
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  }, [attachingEntry, displayEntries, timelineRepliesByParentId]);
  const parentContextLabelsByEntryId = useMemo(() => {
    const labels = new Map<string, string>();
    if (sortMode !== "date-added") return labels;

    const possibleParents = [...displayEntries, ...generatedPanelReferenceEntries];
    displayEntries.forEach((entry) => {
      if (isManualEntry(entry) && isReplyEntry(entry)) {
        const parentEntryId = getManualNote(entry).parent_entry_id;
        const parentEntry = possibleParents.find((item) => isManualEntry(item) && item.sourceId === parentEntryId);
        if (parentEntry) labels.set(entry.id, entryTitle(parentEntry));
      }

      if (isAttachedGeneratedNote(entry)) {
        const noteTags = new Set(getAttachedGeneratedNoteTags(entry));
        const generatedParent = possibleParents.find((item) => (
          isGeneratedBookEntry(item) && getGeneratedEntryNoteTags(item).some((tag) => noteTags.has(tag))
        ));
        if (generatedParent) labels.set(entry.id, entryTitle(generatedParent));
      }
    });

    return labels;
  }, [displayEntries, generatedPanelReferenceEntries, sortMode]);

  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current !== null) window.clearTimeout(highlightTimeoutRef.current);
    };
  }, []);

  function showEntryHighlight(entryId: string) {
    setHighlightedEntryId(entryId);
    if (highlightTimeoutRef.current !== null) window.clearTimeout(highlightTimeoutRef.current);
    highlightTimeoutRef.current = window.setTimeout(() => {
      setHighlightedEntryId((current) => (current === entryId ? null : current));
      highlightTimeoutRef.current = null;
    }, 3000);
  }

  function entryHighlightClassName(entryId: string): string | false {
    return highlightedEntryId === entryId &&
      "ring-2 ring-primary/25 ring-offset-4 ring-offset-background transition-shadow duration-500";
  }

  useEffect(() => {
    if (!selectedEntryId) {
      consumedSelectedEntryIdRef.current = null;
      return;
    }
    if (consumedSelectedEntryIdRef.current === selectedEntryId) return;

    const timeoutId = window.setTimeout(() => {
      const timeline = visibleEntriesRef.current;
      if (!timeline || timeline.closest("[inert]")) return;
      const target = timeline.querySelector<HTMLElement>(`#${journalEntryElementId(selectedEntryId)}`);
      if (!target) return;

      consumedSelectedEntryIdRef.current = selectedEntryId;
      if (initialEntryLimit !== undefined) setShowAllEntries(true);
      target.scrollIntoView({ block: "center", behavior: "smooth" });
      target.focus({ preventScroll: true });
      showEntryHighlight(selectedEntryId);

      if (searchParams.get("entry") === selectedEntryId) {
        const nextSearchParams = new URLSearchParams(searchParams);
        nextSearchParams.delete("entry");
        setSearchParams(nextSearchParams, { replace: true });
      }
    }, 100);

    return () => window.clearTimeout(timeoutId);
  }, [initialEntryLimit, searchParams, selectedEntryId, setSearchParams, splitEntries.visible, timelineRepliesByParentId]);

  async function handleHide(entry: JournalTimelineEntry) {
    if (!user) return;
    const input = getEntryVisibilityInput(entry);
    const key = getJournalVisibilityKey(input);
    setBusyEntryId(entry.id);
    try {
      await hideJournalEntry({ ...input, userId: user.id });
      setHiddenEntries((current) => new Set(current).add(key));
    } finally {
      setBusyEntryId(null);
    }
  }

  async function handleRestore(entry: JournalTimelineEntry) {
    const input = getEntryVisibilityInput(entry);
    const key = getJournalVisibilityKey(input);
    setBusyEntryId(entry.id);
    try {
      await restoreJournalEntry(input);
      setHiddenEntries((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    } finally {
      setBusyEntryId(null);
    }
  }

  function requestTimelineDelete(entry: ManualJournalTimelineEntry) {
    setPendingDelete({ type: isAttachedNote(entry) ? "note" : "entry", entry });
  }

  async function performEntryDelete(entry: ManualJournalTimelineEntry) {
    setBusyEntryId(entry.id);
    try {
      await deleteManualEntry(entry);
      onEntryDeleted?.(entry);
      setPendingDelete(null);
    } finally {
      setBusyEntryId(null);
    }
  }

  function startEditing(entry: ManualJournalTimelineEntry, trigger: HTMLButtonElement | null) {
    editTriggerRef.current = trigger;
    setComposerParentEntry(null);
    setGeneratedComposerTarget(null);
    const editableId = "originalId" in entry && typeof entry.originalId === "string"
      ? entry.originalId
      : entry.id;
    setEditingEntry({ ...entry, id: editableId });
  }

  function startReply(entry: JournalTimelineEntry, trigger: HTMLButtonElement | null) {
    if (isGeneratedAttachableEntry(entry)) {
      noteTriggerRef.current = trigger;
      savedGeneratedNotesRef.current.clear();
      const sessions = entry.metadata?.sessions ?? [];
      setComposerParentEntry(null);
      setEditingEntry(null);

      setGeneratedComposerTarget({ entry, session: sessions[0] });
      return;
    }

    if (!isManualEntry(entry) || isReplyEntry(entry) || isAttachedGeneratedNote(entry)) return;
    noteTriggerRef.current = trigger;
    setComposerParentEntry(entry);
    setGeneratedComposerTarget(null);
    setEditingEntry(null);
  }

  function startAttaching(entry: ManualJournalTimelineEntry) {
    setAttachingEntry(entry);
    setAttachingError(null);
  }

  async function updateManualEntryParent(
    entry: ManualJournalTimelineEntry,
    parentEntryId: string | null,
  ): Promise<ManualJournalEntryRecord> {
    const note = getManualNote(entry);
    const tags = normalizeJournalTags(note.tags).filter(
      (tag) => parentEntryId
        ? !tag.startsWith(GENERATED_EVENT_NOTE_TAG_PREFIX) && !tag.startsWith(READING_LOG_NOTE_TAG_PREFIX)
        : true,
    );

    return saveManualEntryFields(entry, { ...manualEntryFields(note), tags, parentEntryId });
  }

  async function handleAttachTarget(target: ManualJournalTimelineEntry) {
    if (!attachingEntry) return;

    setBusyEntryId(attachingEntry.id);
    setAttachingBusyEntryId(target.id);
    setAttachingError(null);
    try {
      const previousParentEntryId = getManualNote(attachingEntry).parent_entry_id;
      const updatedNote = await updateManualEntryParent(attachingEntry, target.sourceId);
      const updatedEntry = replaceManualEntryRecord(attachingEntry, updatedNote) as ManualJournalTimelineEntry;

      setTimelineRepliesByParentId((current) => {
        const next = { ...current };
        if (previousParentEntryId) {
          next[previousParentEntryId] = (next[previousParentEntryId] ?? []).filter((item) => item.id !== attachingEntry.id);
        }
        next[target.sourceId] = [
          ...(next[target.sourceId] ?? []).filter((item) => item.id !== attachingEntry.id),
          updatedEntry,
        ];
        return next;
      });
      if (isAttachedGeneratedNote(attachingEntry)) {
        updateOptimisticReadingSessionSplitsAfterUnattach(attachingEntry);
      }
      setAttachingEntry(null);
      onEntryUpdated?.(updatedEntry);
    } catch (error) {
      setAttachingError(error instanceof Error ? error.message : "Could not attach this entry.");
    } finally {
      setBusyEntryId(null);
      setAttachingBusyEntryId(null);
    }
  }

  function requestUnattachNote(entry: ManualJournalTimelineEntry) {
    setPendingRelationshipAction({ type: "unattach", entry });
  }

  function updateOptimisticReadingSessionSplitsAfterUnattach(entry: ManualJournalTimelineEntry) {
    getAttachedGeneratedNoteTags(entry)
      .filter((tag) => tag.startsWith(READING_LOG_NOTE_TAG_PREFIX))
      .forEach((tag) => {
        const hasAnotherNoteForSession = visibleEntries.some((item) => (
          item.id !== entry.id && isAttachedGeneratedNote(item) && getAttachedGeneratedNoteTags(item).includes(tag)
        ));
        if (!hasAnotherNoteForSession) {
          setOptimisticUncompressedReadingLogIds((current) => {
            const next = new Set(current);
            next.delete(tag.slice(READING_LOG_NOTE_TAG_PREFIX.length));
            return next;
          });
        }
      });
  }

  async function performUnattachNote(entry: ManualJournalTimelineEntry) {
    setBusyEntryId(entry.id);
    try {
      const note = getManualNote(entry);
      const tags = normalizeJournalTags(note.tags).filter(
        (tag) => !tag.startsWith(GENERATED_EVENT_NOTE_TAG_PREFIX) && !tag.startsWith(READING_LOG_NOTE_TAG_PREFIX),
      );
      const updatedNote = await saveManualEntryFields(entry, {
        ...manualEntryFields(note), tags, parentEntryId: null,
      });
      const updatedEntry = replaceManualEntryRecord(entry, updatedNote) as ManualJournalTimelineEntry;
      const parentEntryId = note.parent_entry_id;
      if (parentEntryId) {
        setTimelineRepliesByParentId((current) => ({
          ...current,
          [parentEntryId]: (current[parentEntryId] ?? []).filter((item) => item.id !== entry.id),
        }));
      }
      updateOptimisticReadingSessionSplitsAfterUnattach(entry);
      setPendingRelationshipAction(null);
      onEntryUpdated?.(updatedEntry);
    } finally {
      setBusyEntryId(null);
    }
  }

  async function confirmPendingRelationshipAction() {
    if (!pendingRelationshipAction) return;
    await performUnattachNote(pendingRelationshipAction.entry);
  }

  function toggleEntryHidden(entry: JournalTimelineEntry) {
    void (isEntryHidden(entry) ? handleRestore(entry) : handleHide(entry));
  }

  async function handleToggleSaved(entry: JournalTimelineEntry) {
    if (!isManualEntry(entry)) return;
    setBusyEntryId(entry.id);
    try {
      const note = getManualNote(entry);
      const nextFavorite = !note.is_favorite;
      const updatedNote = await saveManualEntryFields(entry, {
        ...manualEntryFields(note), isFavorite: nextFavorite,
      });
      const updatedEntry = replaceManualEntryRecord(entry, updatedNote);
      const updatedManualEntry = updatedEntry as ManualJournalTimelineEntry;
      if (isReplyEntry(updatedManualEntry)) {
        const parentEntryId = getManualNote(updatedManualEntry).parent_entry_id;
        if (parentEntryId) {
          setTimelineRepliesByParentId((current) => ({
            ...current,
            [parentEntryId]: (current[parentEntryId] ?? []).map((item) => (item.id === entry.id ? updatedManualEntry : item)),
          }));
        }
      }
      onEntryUpdated?.(updatedEntry);
    } finally {
      setBusyEntryId(null);
    }
  }

  function handleEditingEntrySaved(
    note: ManualJournalEntryRecord,
  ) {
    if (!editingEntry) return;
    if (isAttachedNote(editingEntry)) {
      handleReplyEditSaved(editingEntry, note);
      return;
    }
    const previousTarget = getManualEntryDialogEntity(editingEntry);
    const destination = getManualEntryDialogEntity(manualRecordToJournalEntry(note));
    if (previousTarget.id !== destination.id && note.public_id) {
      navigate(journalRouteForPublicId(note.public_id));
      return;
    }
    const updatedEntry = replaceManualEntryRecord(editingEntry, note);
    onEntryUpdated?.(updatedEntry);
    onEntryEdit?.(updatedEntry);
  }

  function handleComposerEntrySaved(
    parentEntry: ManualJournalTimelineEntry,
    note: ManualJournalEntryRecord,
  ) {
    const replyEntry = manualRecordToJournalEntry(note);
    setTimelineRepliesByParentId((current) => ({
      ...current,
      [parentEntry.sourceId]: [
        ...(current[parentEntry.sourceId] ?? []).filter((item) => item.id !== replyEntry.id),
        replyEntry,
      ],
    }));
  }

  function handleGeneratedNoteSaved(
    target: GeneratedNoteTarget,
    note: ManualJournalEntryRecord,
  ) {
    const createdEntry = manualRecordToJournalEntry(note);
    if (target.session) {
      setOptimisticUncompressedReadingLogIds((current) => new Set(current).add(target.session!.id));
    }
    if (savedGeneratedNotesRef.current.has(note.id)) {
      onEntryUpdated?.(createdEntry);
    } else {
      savedGeneratedNotesRef.current.add(note.id);
      onEntryCreated?.(createdEntry);
    }
  }

  function restoreNoteFocus(event: Event) {
    event.preventDefault();
    const trigger = noteTriggerRef.current;
    const fallback = visibleEntriesRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Entry actions"]');
    (trigger?.isConnected ? trigger : fallback)?.focus({ preventScroll: true });
  }

  function handleReplyEditSaved(
    entry: ManualJournalTimelineEntry,
    note: ManualJournalEntryRecord,
  ) {
    const updatedEntry = replaceManualEntryRecord(entry, note) as ManualJournalTimelineEntry;
    const parentEntryId = getManualNote(updatedEntry).parent_entry_id;
    const previousReadingLogIds = getAttachedGeneratedNoteTags(entry)
      .map(getReadingLogSessionIdFromTag)
      .filter((sessionId): sessionId is string => Boolean(sessionId));
    const nextReadingLogIds = getAttachedGeneratedNoteTags(updatedEntry)
      .map(getReadingLogSessionIdFromTag)
      .filter((sessionId): sessionId is string => Boolean(sessionId));

    if (parentEntryId) {
      setTimelineRepliesByParentId((current) => ({
        ...current,
        [parentEntryId]: (current[parentEntryId] ?? []).map((item) => (item.id === entry.id ? updatedEntry : item)),
      }));
    }
    if (previousReadingLogIds.length > 0 || nextReadingLogIds.length > 0) {
      setOptimisticUncompressedReadingLogIds((current) => {
        const next = new Set(current);
        nextReadingLogIds.forEach((sessionId) => next.add(sessionId));
        previousReadingLogIds.forEach((sessionId) => {
          if (nextReadingLogIds.includes(sessionId)) return;
          const hasAnotherNoteForSession = visibleEntries.some((item) => (
            item.id !== entry.id &&
            isAttachedGeneratedNote(item) &&
            getAttachedGeneratedNoteTags(item).includes(getReadingLogNoteTag(sessionId))
          ));
          if (!hasAnotherNoteForSession) next.delete(sessionId);
        });
        return next;
      });
    }
    onEntryUpdated?.(updatedEntry);
  }

  function requestNoteDelete(entry: ManualJournalTimelineEntry) {
    setPendingDelete({ type: "note", entry });
  }

  async function performNoteDelete(entry: ManualJournalTimelineEntry) {
    setBusyEntryId(entry.id);
    try {
      await deleteManualEntry(entry);
      const parentEntryId = getManualNote(entry).parent_entry_id;
      if (parentEntryId) {
        setTimelineRepliesByParentId((current) => ({
          ...current,
          [parentEntryId]: (current[parentEntryId] ?? []).filter((item) => item.id !== entry.id),
        }));
      }
      getAttachedGeneratedNoteTags(entry)
        .filter((tag) => tag.startsWith(READING_LOG_NOTE_TAG_PREFIX))
        .forEach((tag) => {
          const hasAnotherNoteForSession = visibleEntries.some((item) => (
            item.id !== entry.id && isAttachedGeneratedNote(item) && getAttachedGeneratedNoteTags(item).includes(tag)
          ));
          if (!hasAnotherNoteForSession) {
            setOptimisticUncompressedReadingLogIds((current) => {
              const next = new Set(current);
              next.delete(tag.slice(READING_LOG_NOTE_TAG_PREFIX.length));
              return next;
            });
          }
        });
      onEntryDeleted?.(entry);
      setPendingDelete(null);
    } finally {
      setBusyEntryId(null);
    }
  }

  async function confirmPendingDelete() {
    if (!pendingDelete) return;

    if (pendingDelete.type === "entry") {
      await performEntryDelete(pendingDelete.entry);
      return;
    }

    await performNoteDelete(pendingDelete.entry);
  }

  function handleInlineComposerSaved(note: ManualJournalEntryRecord) {
    onEntryCreated?.(manualRecordToJournalEntry(note));
  }

  if (entries.length === 0 && !inlineComposer?.open) {
    return (
      <>
        {renderListControls?.(entries.length === 0 ? [] : tagOptions)}
        <div className="flex h-40 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
          {emptyMessage}
        </div>
      </>
    );
  }

  if (entries.length === 0 && inlineComposer?.open) {
    return (
      <div className={cn("mr-auto max-w-5xl", className)}>
        <InlineJournalEntryComposer
          open={inlineComposer.open}
          entity={inlineComposer.entity}
          initialBookId={inlineComposer.initialBookId}
          initialTags={inlineComposer.initialTags}
          entryLinkTargets={journalLinkTargets}
          onCancel={() => inlineComposer.onOpenChange(false)}
          onSaved={handleInlineComposerSaved}
        />
      </div>
    );
  }

  function readEntry(entry: JournalTimelineEntry, trigger: HTMLButtonElement) {
    readerTriggerRef.current = trigger;
    setReadingEntry(entry);
    setReaderOpen(true);
  }

  const readingText = readingEntry && isGeneratedBookEntry(readingEntry)
    ? readingEntry.description ?? ""
    : readingEntry ? entryContentText(readingEntry) : "";
  const editedSessionTags = editingEntry ? new Set(getAttachedGeneratedNoteTags(editingEntry)) : null;
  const editedSessionParent = editedSessionTags?.size
    ? generatedPanelReferenceEntries.find((entry) => getGeneratedEntryNoteTags(entry).some((tag) => editedSessionTags.has(tag)))
    : undefined;
  const readerTextClassName = readingText.length > 2400 || readingText.split("\n").length > 30
    ? "text-[13px] leading-5"
    : "text-sm leading-6";

  function attachedCountForEntry(entry: JournalTimelineEntry): number {
    if (isGeneratedBookEntry(entry)) {
      return getGeneratedEntryNoteTags(entry).flatMap((tag) => generatedAttachedNotesByTag.get(tag) ?? []).length;
    }
    if (isManualEntry(entry) && !isReplyEntry(entry)) {
      return timelineRepliesByParentId[entry.sourceId]?.length ?? 0;
    }
    return 0;
  }

  function renderListThread(entry: ManualJournalTimelineEntry) {
    const isHidden = isEntryHidden(entry);
    const replies = isHidden ? [] : (timelineRepliesByParentId[entry.sourceId] ?? []);
    const matchesReply = listView?.matchesReply;
    const timelineReplies = replies.filter((reply) => {
      if ((tagFilterActive || matchesReply) && isEntryHidden(reply)) return false;
      return !matchesReply || selectedEntryId === reply.sourceId || matchesReply(reply);
    });

    return (
      <div
        key={entry.id}
        id={journalEntryElementId(entry.sourceId)}
        tabIndex={-1}
        className={cn(
          "scroll-mt-24 rounded-xl outline-none transition-shadow duration-500",
          entryHighlightClassName(entry.sourceId),
        )}
      >
        <ListJournalEntry
          entry={entry}
          entityPreview={listView?.getEntityPreview?.(entry)}
          onRead={(trigger) => readEntry(entry, trigger)}
          busy={busyEntryId === entry.id}
          isHidden={isHidden}
          attachedCount={attachedCountForEntry(entry)}
          backlinks={backlinksByPublicId.get(getJournalEntryPublicId(entry) ?? "") ?? []}
          onToggleSaved={(item) => void handleToggleSaved(item)}
          onReply={startReply}
          onAttach={startAttaching}
          onUnattach={requestUnattachNote}
          onToggleHidden={toggleEntryHidden}
          onEdit={startEditing}
          onDelete={requestTimelineDelete}
          parentContextLabel={parentContextLabelsByEntryId.get(entry.id)}
          allowAttach={(timelineRepliesByParentId[entry.sourceId]?.length ?? 0) === 0}
        />
        {timelineReplies.map((reply) => (
          <div
            key={reply.id}
            id={journalEntryElementId(reply.sourceId)}
            tabIndex={-1}
            className={cn(
              "relative mt-2 scroll-mt-24 rounded-xl outline-none transition-shadow duration-500",
              entryHighlightClassName(reply.sourceId),
            )}
          >
            <CornerDownRight className="pointer-events-none absolute start-0 top-4 size-4 text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">Attached entry</span>
            <ListJournalEntry
              entry={reply}
              entityPreview={listView?.getEntityPreview?.(reply)}
              onRead={(trigger) => readEntry(reply, trigger)}
              busy={busyEntryId === reply.id}
              isHidden={isEntryHidden(reply)}
              backlinks={backlinksByPublicId.get(getJournalEntryPublicId(reply) ?? "") ?? []}
              onToggleSaved={(item) => void handleToggleSaved(item)}
              onAttach={startAttaching}
              onUnattach={requestUnattachNote}
              onToggleHidden={toggleEntryHidden}
              onEdit={startEditing}
              onDelete={requestNoteDelete}
              allowAttach
              indented
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      {renderListControls?.(tagOptions)}
      {layout === "list" && listEntries.length > 0 ? (
        <div ref={visibleEntriesRef} className={cn("mr-auto max-w-5xl space-y-3", className)}>
          {inlineComposer && (
            <InlineJournalEntryComposer
              open={inlineComposer.open}
              entity={inlineComposer.entity}
              initialBookId={inlineComposer.initialBookId}
              initialTags={inlineComposer.initialTags}
              entryLinkTargets={journalLinkTargets}
              onCancel={() => inlineComposer.onOpenChange(false)}
              onSaved={handleInlineComposerSaved}
            />
          )}
          <div className="space-y-3">{renderedListEntries.map(renderListThread)}</div>
          {initialEntryLimit !== undefined && listEntries.length > initialEntryLimit && (
            <Button type="button" variant="outline" aria-expanded={showAllEntries} onClick={() => setShowAllEntries(!showAllEntries)}>
              {showAllEntries ? "Show fewer" : "Show all"}
            </Button>
          )}
        </div>
      ) : !listView && splitEntries.visible.length > 0 ? (
        <div ref={visibleEntriesRef} className={cn(layout === "cards" ? "grid gap-3 md:grid-cols-2" : "space-y-4", className)}>
          {inlineComposer && layout !== "cards" && (
            <InlineJournalEntryComposer
              open={inlineComposer.open}
              entity={inlineComposer.entity}
              initialBookId={inlineComposer.initialBookId}
              initialTags={inlineComposer.initialTags}
              entryLinkTargets={journalLinkTargets}
              onCancel={() => inlineComposer.onOpenChange(false)}
              onSaved={handleInlineComposerSaved}
            />
          )}
          {splitEntries.visible.map((entry, index) => {
            const parentManualEntry = isManualEntry(entry) ? entry : null;
            const timelineReplies = parentManualEntry ? timelineRepliesByParentId[parentManualEntry.sourceId] ?? [] : [];
            const generatedAttachedNotes = isGeneratedBookEntry(entry)
              ? getGeneratedEntryNoteTags(entry).flatMap((tag) => generatedAttachedNotesByTag.get(tag) ?? [])
              : [];
            return layout === "cards" ? (
              <div
                key={entry.id}
                id={journalEntryElementId(entry.sourceId)}
                tabIndex={-1}
                className={cn(
                  "space-y-3 scroll-mt-24 rounded-sm outline-none transition-shadow duration-500",
                  entryHighlightClassName(entry.sourceId),
                )}
              >
                {parentContextLabelsByEntryId.has(entry.id) && (
                  <p className="text-xs text-muted-foreground">with {parentContextLabelsByEntryId.get(entry.id)}</p>
                )}
                {previewMode ? (
                  <JournalEntryCard
                    entry={entry}
                    date={entryDate(entry)}
                    onRead={(trigger) => readEntry(entry, trigger)}
                    showTags={false}
                  />
                ) : (
                  <div className="relative h-full">
                    <JournalEntryCard
                      entry={entry}
                      date={entryDate(entry)}
                      onRead={(trigger) => readEntry(entry, trigger)}
                      showTags
                      actions={
                        <JournalEntryActionsMenu
                          entry={entry}
                          busy={busyEntryId === entry.id}
                          isHidden={isEntryHidden(entry)}
                          attachedCount={attachedCountForEntry(entry)}
                          onToggleSaved={(item) => void handleToggleSaved(item)}
                          onReply={startReply}
                          onAttach={startAttaching}
                          onUnattach={requestUnattachNote}
                          onToggleHidden={toggleEntryHidden}
                          onEdit={startEditing}
                          onDelete={requestTimelineDelete}
                          allowAttach={!(isManualEntry(entry) && timelineReplies.length > 0)}
                        />
                      }
                    />
                  </div>
                )}
              </div>
            ) : (
              <div
                key={entry.id}
                id={journalEntryElementId(entry.sourceId)}
                tabIndex={-1}
                className={cn(
                  "relative space-y-3 scroll-mt-24 rounded-sm outline-none transition-shadow duration-500",
                  entryHighlightClassName(entry.sourceId),
                  index < splitEntries.visible.length - 1 &&
                    "before:absolute before:left-3 before:top-6 before:-bottom-4 before:w-px before:bg-border",
                )}
              >
                <TimelineRow
                  entry={entry}
                  index={index}
                  total={splitEntries.visible.length}
                  busy={busyEntryId === entry.id}
                  isHidden={isEntryHidden(entry)}
                  attachedCount={attachedCountForEntry(entry)}
                  onToggleSaved={(item) => void handleToggleSaved(item)}
                  onReply={startReply}
                  onAttach={startAttaching}
                  onUnattach={requestUnattachNote}
                  onToggleHidden={toggleEntryHidden}
                  onEdit={startEditing}
                  onDelete={requestTimelineDelete}
                  parentContextLabel={parentContextLabelsByEntryId.get(entry.id)}
                  allowAttach={!(isManualEntry(entry) && (timelineRepliesByParentId[entry.sourceId]?.length ?? 0) > 0)}
                  showConnector={false}
                />
                {parentManualEntry && timelineReplies.map((reply) => (
                  <div
                    key={reply.id}
                    id={journalEntryElementId(reply.sourceId)}
                    tabIndex={-1}
                    className={cn(
                      "scroll-mt-24 rounded-sm outline-none transition-shadow duration-500",
                      entryHighlightClassName(reply.sourceId),
                    )}
                  >
                    <TimelineReplyRow
                      entry={reply}
                      busy={busyEntryId === reply.id}
                      isHidden={isEntryHidden(reply)}
                      onToggleSaved={(item) => void handleToggleSaved(item)}
                      onAttach={startAttaching}
                      onUnattach={requestUnattachNote}
                      onToggleHidden={toggleEntryHidden}
                      onEdit={startEditing}
                      onDelete={requestNoteDelete}
                    />
                  </div>
                ))}
                {isGeneratedBookEntry(entry) && generatedAttachedNotes.map((note) => (
                  <div
                    key={note.id}
                    id={journalEntryElementId(note.sourceId)}
                    tabIndex={-1}
                    className={cn(
                      "scroll-mt-24 rounded-sm outline-none transition-shadow duration-500",
                      entryHighlightClassName(note.sourceId),
                    )}
                  >
                    <TimelineReplyRow
                      entry={note}
                      busy={busyEntryId === note.id}
                      isHidden={isEntryHidden(note)}
                      onToggleSaved={(item) => void handleToggleSaved(item)}
                      onAttach={startAttaching}
                      onUnattach={requestUnattachNote}
                      onToggleHidden={toggleEntryHidden}
                      onEdit={startEditing}
                      onDelete={requestNoteDelete}
                    />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className={cn("mr-auto max-w-5xl space-y-4", className)}>
          {inlineComposer && (
            <InlineJournalEntryComposer
              open={inlineComposer.open}
              entity={inlineComposer.entity}
              initialBookId={inlineComposer.initialBookId}
              initialTags={inlineComposer.initialTags}
              entryLinkTargets={journalLinkTargets}
              onCancel={() => inlineComposer.onOpenChange(false)}
              onSaved={handleInlineComposerSaved}
            />
          )}
          {!inlineComposer?.open && (
            <div className="flex min-h-28 items-center justify-center rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              {matchesEntry || entries.length === 0 ? emptyMessage : "All entries are hidden."}
            </div>
          )}
        </div>
      )}

      {hiddenListEntries.length > 0 && (
        <div className="mt-4">
          <Button type="button" variant="outline" size="sm" onClick={() => setHiddenSectionOpen((open) => !open)}>
            {hiddenSectionOpen ? "Hide hidden entries" : "Show hidden entries"}
          </Button>
          {hiddenSectionOpen && (
            <div className="mt-3 space-y-4 rounded-lg border border-dashed p-3">
              {hiddenListEntries.map((entry, index) => layout === "list" && isManualEntry(entry) ? (
                <ListJournalEntry
                  key={entry.id}
                  entry={entry}
                  entityPreview={listView?.getEntityPreview?.(entry)}
                  onRead={(trigger) => readEntry(entry, trigger)}
                  busy={busyEntryId === entry.id}
                  isHidden
                  attachedCount={attachedCountForEntry(entry)}
                  backlinks={backlinksByPublicId.get(getJournalEntryPublicId(entry) ?? "") ?? []}
                  onToggleSaved={(item) => void handleToggleSaved(item)}
                  onReply={startReply}
                  onAttach={startAttaching}
                  onUnattach={requestUnattachNote}
                  onToggleHidden={toggleEntryHidden}
                  onEdit={startEditing}
                  onDelete={requestTimelineDelete}
                  parentContextLabel={parentContextLabelsByEntryId.get(entry.id)}
                  allowAttach={(timelineRepliesByParentId[entry.sourceId]?.length ?? 0) === 0}
                />
              ) : (
                <TimelineRow
                  key={entry.id}
                  entry={entry}
                  index={index}
                  total={splitEntries.hidden.length}
                  busy={busyEntryId === entry.id}
                  isHidden={isEntryHidden(entry)}
                  attachedCount={attachedCountForEntry(entry)}
                  onToggleSaved={(item) => void handleToggleSaved(item)}
                  onReply={startReply}
                  onAttach={startAttaching}
                  onUnattach={requestUnattachNote}
                  onToggleHidden={toggleEntryHidden}
                  onEdit={startEditing}
                  onDelete={requestTimelineDelete}
                  parentContextLabel={parentContextLabelsByEntryId.get(entry.id)}
                  allowAttach={!(isManualEntry(entry) && (timelineRepliesByParentId[entry.sourceId]?.length ?? 0) > 0)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {composerParentEntry && (
        <AddJournalEntryDialog open attachedNote focusContent
          entity={getManualEntryDialogEntity(composerParentEntry)}
          parentEntryId={composerParentEntry.sourceId}
          entryLinkTargets={journalLinkTargets}
          onOpenChange={(open) => { if (!open) setComposerParentEntry(null); }}
          onCloseAutoFocus={restoreNoteFocus}
          onSaved={(note) => handleComposerEntrySaved(composerParentEntry, note)}
        />
      )}

      {generatedComposerTarget && (
        <AddGeneratedNoteDialog
          target={generatedComposerTarget}
          entryLinkTargets={journalLinkTargets}
          onClose={() => setGeneratedComposerTarget(null)}
          onCloseAutoFocus={restoreNoteFocus}
          onSaved={handleGeneratedNoteSaved}
        />
      )}

      {editingEntry && (
        <EditJournalEntryDialog
          entry={editingEntry}
          generatedParentEntry={editedSessionParent}
          entryLinkTargets={journalLinkTargetsExcept(editingEntry)}
          onClose={() => setEditingEntry(null)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const trigger = editTriggerRef.current?.isConnected
              ? editTriggerRef.current
              : visibleEntriesRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Entry actions"]');
            trigger?.focus({ preventScroll: true });
          }}
          onSaved={handleEditingEntrySaved}
        />
      )}

      <Dialog open={readerOpen} onOpenChange={setReaderOpen}>
        <DialogContent
          className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            readerContentRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            readerTriggerRef.current?.focus({ preventScroll: true });
          }}
        >
          {readingEntry && (
            <>
              <DialogTitle className="sr-only">
                {readingEntry.type === "passage" || readingEntry.type === "review" ? getJournalEntryTypeLabel(readingEntry) : "Journal entry"}
              </DialogTitle>
              <div
                ref={readerContentRef}
                tabIndex={-1}
                className="min-h-0 overflow-y-auto overscroll-contain p-5 outline-none [overflow-wrap:anywhere]"
                onClickCapture={(event) => {
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  const href = event.target instanceof Element ? event.target.closest("a:not([data-journal-tag])")?.getAttribute("href") : null;
                  if (href?.startsWith("/") && !href.startsWith("//")) setReaderOpen(false);
                }}
              >
                <DialogDescription asChild>
                  <time dateTime={entryDate(readingEntry)} className="mb-2 block pr-8 text-[11px] font-semibold tracking-widest uppercase">
                    {formatJournalDate(entryDate(readingEntry))}
                  </time>
                </DialogDescription>
                {isManualEntry(readingEntry) ? (
                  <>
                    <NotebookEntryContent entry={readingEntry} textClassName={readerTextClassName} />
                    <NotebookEntryMeta entry={readingEntry} parentContextLabel={parentContextLabelsByEntryId.get(readingEntry.id)}
                      onTagClick={() => setReaderOpen(false)} />
                    <JournalEntryBacklinks backlinks={backlinksByPublicId.get(getJournalEntryPublicId(readingEntry) ?? "") ?? []} />
                  </>
                ) : (
                  <div className="space-y-2">
                    <p className={cn("font-medium", readerTextClassName)}>{displayEntryTitle(readingEntry)}</p>
                    <FormattedNoteContent markdown={readingText} className={readerTextClassName} />
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(attachingEntry)}
        onOpenChange={(open) => {
          if (!open) {
            setAttachingEntry(null);
            setAttachingError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Attach to entry</DialogTitle>
            <DialogDescription>Choose the entry this should become attached to.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[22rem] space-y-2 overflow-y-auto pr-1">
            {availableAttachTargets.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                No compatible parent entries are available.
              </p>
            ) : (
              availableAttachTargets.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="w-full rounded-lg border bg-background p-3 text-left transition-colors hover:border-primary/35 hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={attachingBusyEntryId === entry.id}
                  onClick={() => void handleAttachTarget(entry)}
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-medium">{entryTitle(entry)}</p>
                    <p className="shrink-0 text-xs text-muted-foreground">{formatJournalDate(entryDate(entry))}</p>
                  </div>
                  <FormattedNoteContent markdown={getManualNote(entry).content} className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground" />
                </button>
              ))
            )}
          </div>
          {attachingError && <p className="text-sm text-destructive">{attachingError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAttachingEntry(null)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(pendingRelationshipAction)} onOpenChange={(open) => !open && setPendingRelationshipAction(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Unattach this note?</DialogTitle>
            <DialogDescription>This will remove the note from its parent entry and turn it into a normal journal entry.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingRelationshipAction(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={pendingRelationshipAction ? busyEntryId === pendingRelationshipAction.entry.id : false}
              onClick={() => void confirmPendingRelationshipAction()}
            >
              Unattach
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(pendingDelete)} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>
            {pendingDelete?.type === "note" ? "Delete this note?" : "Delete this entry?"}
          </DialogTitle>
          <DialogDescription>
            {pendingDelete?.type === "note"
              ? "This will permanently delete this note. This cannot be undone."
              : "This will permanently delete this journal entry and any notes attached to it. This cannot be undone."}
          </DialogDescription>
          <DialogFooter>
            <Button
              type="button"
              variant="destructive"
              disabled={pendingDelete ? busyEntryId === pendingDelete.entry.id : false}
              onClick={() => void confirmPendingDelete()}
            >
              Delete
            </Button>
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
