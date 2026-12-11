import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useForm, Controller } from "react-hook-form";
import { ImagePlus, NotebookPen, PlusCircle, X } from "lucide-react";
import { CreationDialogContent } from "@/components/redesign/CreationDialogContent";
import { FormRadioOptions } from "@/components/redesign/FormRadioOptions";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import SaveCancelBar from "@/components/SaveCancelBar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import InlineMarkdownEditor from "@/components/InlineMarkdownEditor";
import { JournalEntryTargetPicker, type JournalEntryTarget } from "@/components/JournalEntryTargetPicker";
import MarkdownEditor from "@/components/MarkdownEditor";
import { ReorderableListRow } from "@/components/ReorderableListRow";
import { useAuth } from "@/context/AuthContext";
import { useAuthorsContext } from "@/context/AuthorsContext";
import { useBooksContext } from "@/context/BooksContext";
import { useSeries } from "@/hooks/useSeries";
import { createBookJournalEntryRecord, updateBookJournalEntryRecord } from "@/lib/bookJournal";
import { createAuthorJournalEntryRecord, updateAuthorJournalEntryRecord } from "@/lib/authorJournal";
import {
  detachJournalEntryMediaItem,
  removeLegacyJournalMediaReferences,
  sortJournalMedia,
  sourceForJournalEntryRecord,
  updateJournalEntryMediaItem,
  uploadJournalImage,
} from "@/lib/journalMedia";
import type { JournalLinkTarget } from "@/lib/journalLinks";
import { isInternalJournalTag, isJournalReviewTag, journalTagKey, normalizeJournalTags, visibleJournalTags } from "@/lib/journalTags";
import { fetchJournalTagOptions } from "@/lib/journalTagManagement";
import { createSeriesJournalEntryRecord, updateSeriesJournalEntryRecord } from "@/lib/seriesJournal";
import { reassignJournalThread } from "@/lib/journalReassignment";
import { saveStandaloneJournalEntry } from "@/lib/standaloneJournal";
import { cn, getTodayLocalDate } from "@/lib/utils";
import type { JournalScopeType, JournalEntryLabel, JournalEntryMediaItem, ManualJournalEntryRecord } from "@/types";

interface AddJournalEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialBookId?: string;
  entity?: { type: JournalScopeType; id?: string };
  initialEntry?: ManualJournalEntryRecord | null;
  parentEntryId?: string | null;
  initialPageStart?: string | number | null;
  initialNoteDate?: string | null;
  initialTags?: string[];
  preferInitialPageAndDate?: boolean;
  systemTags?: string[];
  replaceSystemTagPrefixes?: string[];
  entryLinkTargets?: JournalLinkTarget[];
  formIntro?: ReactNode;
  focusContent?: boolean;
  attachedNote?: boolean;
  lockTarget?: boolean;
  onSaved?: (note: ManualJournalEntryRecord) => void;
  onSubmitSaved?: (note: ManualJournalEntryRecord) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

interface JournalEntryFormProps {
  active?: boolean;
  initialBookId?: string;
  entity?: AddJournalEntryDialogProps["entity"];
  initialEntry?: ManualJournalEntryRecord | null;
  parentEntryId?: string | null;
  initialPageStart?: string | number | null;
  initialNoteDate?: string | null;
  initialTags?: string[];
  preferInitialPageAndDate?: boolean;
  systemTags?: string[];
  replaceSystemTagPrefixes?: string[];
  entryLinkTargets?: JournalLinkTarget[];
  variant?: "dialog" | "inline" | "creation-dialog";
  heading?: ReactNode;
  formIntro?: ReactNode;
  hideEntitySelector?: boolean;
  lockTarget?: boolean;
  footerStart?: ReactNode;
  autoFocus?: boolean;
  autoSave?: boolean;
  onEditorBlur?: (note?: ManualJournalEntryRecord | null) => void;
  onCancel: () => void;
  onSaved?: (note: ManualJournalEntryRecord) => void;
  onSubmitSaved?: (note: ManualJournalEntryRecord) => void;
}

const entryTypeOptions = [
  { value: "quote", label: "Quote" },
  { value: "thought", label: "Thought" },
  { value: "review", label: "Review" },
] as const;
type ManualJournalEntryType = typeof entryTypeOptions[number]["value"];

function getSavedEntryTarget(entry: ManualJournalEntryRecord): JournalEntryTarget {
  if ("book_id" in entry) return { type: "Book", id: entry.book_id };
  if ("series_id" in entry) return { type: "Series", id: entry.series_id };
  if ("author_id" in entry) return { type: "Author", id: entry.author_id };
  return { type: "Standalone", id: "" };
}

interface FormValues {
  target: JournalEntryTarget;
  entryType: ManualJournalEntryType;
  attribution: string;
  content: string;
  pageStart: string;
  noteDate: string;
  tagDraft: string;
  tags: string[];
}

type JournalEntryDraft = FormValues & {
  savedAt: string;
};

type LegacyJournalEntryDraft = Partial<JournalEntryDraft> & {
  bookId?: string;
  entityId?: string;
  title?: string;
};

const JOURNAL_ENTRY_DRAFT_PREFIX = "reading-journal:journal-entry-draft:v1";
const JOURNAL_ENTRY_DRAFT_PREFIX_V2 = "reading-journal:journal-entry-draft:v2";
const EMPTY_SYSTEM_TAGS: string[] = [];
const EMPTY_SYSTEM_TAG_PREFIXES: string[] = [];
const LEGACY_GLOBAL_TARGET: JournalEntryTarget = { type: "Book", id: "" };

function hasDraftContent(values: FormValues): boolean {
  return Boolean(
    values.content.trim() ||
      values.attribution.trim() ||
      values.pageStart.trim() ||
      values.tagDraft.trim() ||
      values.tags.length > 0,
  );
}

function readJournalEntryDraft(key: string | null, initialTarget: JournalEntryTarget): FormValues | null {
  if (!key || typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;

    const draft = JSON.parse(raw) as LegacyJournalEntryDraft;
    if (!draft || typeof draft !== "object") return null;
    const target = draft.target;
    const legacyId = initialTarget.type === "Book" ? draft.bookId : draft.entityId;

    return {
      target: target && typeof target.id === "string" && (target.type === "Book" || target.type === "Series" || target.type === "Author" || target.type === "Standalone")
        ? target
        : { ...initialTarget, id: typeof legacyId === "string" && legacyId ? legacyId : initialTarget.id },
      entryType: draft.entryType === "quote" || draft.entryType === "review" ? draft.entryType : "thought",
      attribution:
        typeof draft.attribution === "string"
          ? draft.attribution
          : draft.entryType === "quote" && typeof draft.title === "string"
            ? draft.title
            : "",
      content: typeof draft.content === "string" ? draft.content : "",
      pageStart: typeof draft.pageStart === "string" ? draft.pageStart : "",
      noteDate: typeof draft.noteDate === "string" ? draft.noteDate : getTodayLocalDate(),
      tagDraft: typeof draft.tagDraft === "string" ? draft.tagDraft : "",
      tags: Array.isArray(draft.tags) ? normalizeJournalTags(draft.tags.filter((tag): tag is string => typeof tag === "string")) : [],
    };
  } catch {
    return null;
  }
}

function writeJournalEntryDraft(key: string | null, values: FormValues, preserveEmpty = false) {
  if (!key || typeof window === "undefined") return;

  try {
    if (!preserveEmpty && !hasDraftContent(values)) {
      window.localStorage.removeItem(key);
      return;
    }

    const draft: JournalEntryDraft = {
      ...values,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Draft saving is a convenience feature. Storage can fail in private mode or when full.
  }
}

function journalEntryDraftSource(entry: ManualJournalEntryRecord): string {
  if ("book_id" in entry) return "book";
  if ("series_id" in entry) return "series";
  return "author_id" in entry ? "author" : "standalone";
}

function removeJournalEntryDraft(key: string | null) {
  if (!key || typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage failures so journal saving and cancelling are not blocked.
  }
}

function SortableJournalMediaRow({
  item,
  disabled,
  onCaptionDraftChange,
  onCaptionSave,
  onRemove,
}: {
  item: JournalEntryMediaItem;
  disabled: boolean;
  onCaptionDraftChange: (itemId: string, caption: string) => void;
  onCaptionSave: (item: JournalEntryMediaItem, caption: string) => void;
  onRemove: (item: JournalEntryMediaItem) => void;
}) {
  const fileName = item.media_attachment.file_name;

  return (
    <ReorderableListRow id={item.id} title={fileName} disabled={disabled} onRemove={() => onRemove(item)}
      thumbnail={<img src={item.thumbnailUrl ?? item.url} alt="" className="h-12 w-8 shrink-0 rounded-md object-cover" />}>
      <Input
        aria-label={`Caption for ${fileName}`}
        value={item.caption ?? ""}
        placeholder="Caption"
        className="mt-1 h-8"
        disabled={disabled}
        onChange={(event) => onCaptionDraftChange(item.id, event.target.value)}
        onBlur={(event) => onCaptionSave(item, event.target.value)}
      />
    </ReorderableListRow>
  );
}

export function JournalEntryForm({
  active = true,
  initialBookId = "",
  entity,
  initialEntry = null,
  parentEntryId = null,
  initialPageStart = null,
  initialNoteDate = null,
  initialTags = [],
  preferInitialPageAndDate = false,
  systemTags = EMPTY_SYSTEM_TAGS,
  replaceSystemTagPrefixes = EMPTY_SYSTEM_TAG_PREFIXES,
  entryLinkTargets,
  variant = "dialog",
  heading,
  formIntro,
  hideEntitySelector = false,
  lockTarget = false,
  footerStart,
  autoFocus = false,
  autoSave = false,
  onEditorBlur,
  onCancel,
  onSaved,
  onSubmitSaved,
}: JournalEntryFormProps) {
  const { user } = useAuth();
  const { books } = useBooksContext();
  const { authors } = useAuthorsContext();
  const { series } = useSeries();
  const savedTarget = initialEntry ? getSavedEntryTarget(initialEntry) : undefined;
  const initialTargetId = savedTarget?.id ?? entity?.id ?? initialBookId;
  const initialTargetType = savedTarget?.type ?? (initialTargetId ? entity?.type ?? "Book" : "Standalone");
  const initialTarget = useMemo(() => ({ type: initialTargetType, id: initialTargetId }), [initialTargetType, initialTargetId]);
  const imagesId = useId();
  const tagInputId = useId();
  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
    setError,
    setValue,
  } = useForm<FormValues>({
    defaultValues: {
      target: initialTarget,
      entryType: "thought",
      attribution: "",
      content: "",
      pageStart: initialPageStart ? String(initialPageStart) : "",
      noteDate: initialNoteDate ?? getTodayLocalDate(),
      tagDraft: "",
      tags: normalizeJournalTags(initialTags),
    },
  });

  const entryType = watch("entryType");
  const content = watch("content");
  const tags = watch("tags");
  const tagDraft = watch("tagDraft");
  const displayedEntryType = tags.some(isJournalReviewTag) ? "review" : entryType;
  const isReview = displayedEntryType === "review";
  const [tagOptions, setTagOptions] = useState<string[]>([]);
  const tagNeedle = journalTagKey(tagDraft);
  const tagSuggestions = tagNeedle ? tagOptions.filter((tag) => {
    const key = journalTagKey(tag);
    return key.includes(tagNeedle) && !tags.some((selected) => journalTagKey(selected) === key);
  }) : [];
  const userId = user?.id;

  useEffect(() => {
    if (!active || !userId || isReview) return;
    const controller = new AbortController();
    setTagOptions([]);
    void fetchJournalTagOptions(userId, controller.signal).then((options) => {
      if (!controller.signal.aborted) setTagOptions(options);
    });
    return () => controller.abort();
  }, [active, isReview, userId]);
  const formValues = watch();
  const formRef = useRef<HTMLFormElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const draftSaveReadyRef = useRef(false);
  const autosaveReadyRef = useRef(false);
  const autosaveSignatureRef = useRef("");
  const [autosaveEntry, setAutosaveEntry] = useState<ManualJournalEntryRecord | null>(initialEntry);
  const [autosaveStatus, setAutosaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const [mediaItems, setMediaItems] = useState<JournalEntryMediaItem[]>(initialEntry?.media ?? []);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const isInline = variant === "inline";
  const isCreationDialog = variant === "creation-dialog";
  const persistedTarget = autosaveEntry ? getSavedEntryTarget(autosaveEntry) : savedTarget;
  const targetLocked = Boolean(lockTarget || parentEntryId || autoSave || persistedTarget?.type === "Standalone");
  const restrictedTarget = persistedTarget?.type === "Standalone" ? undefined : persistedTarget?.type;
  const mediaDragDisabled = uploadingImage || isSubmitting;
  const mediaSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const systemTagsKey = systemTags.join("\u0001");
  const initialTagsKey = normalizeJournalTags(initialTags).join("\u0001");
  const replaceSystemTagPrefixesKey = replaceSystemTagPrefixes.join("\u0001");
  const initialEntryResetKey = initialEntry ? `${journalEntryDraftSource(initialEntry)}:${initialEntry.id}` : "new";
  const hiddenInitialTags = useMemo(
    () =>
      normalizeJournalTags(initialEntry?.tags)
        .filter(isInternalJournalTag)
        .filter((tag) => !replaceSystemTagPrefixes.some((prefix) => tag.startsWith(prefix))),
    [initialEntry?.id, replaceSystemTagPrefixesKey],
  );
  const hiddenSystemTags = useMemo(
    () => normalizeJournalTags([...hiddenInitialTags, ...systemTags]),
    [hiddenInitialTags, systemTagsKey],
  );
  const draftKey = useMemo(() => {
    if (initialEntry) {
      return [
        JOURNAL_ENTRY_DRAFT_PREFIX_V2,
        user?.id ?? "anonymous",
        "edit",
        journalEntryDraftSource(initialEntry),
        initialEntry.id,
      ].join(":");
    }

    return [
      JOURNAL_ENTRY_DRAFT_PREFIX_V2,
      user?.id ?? "anonymous",
      "create",
      initialTarget.type,
      initialTarget.id || "unselected",
      parentEntryId || "root",
      hiddenSystemTags.join(",") || "manual",
      initialTagsKey || "untagged",
    ].join(":");
  }, [hiddenSystemTags, initialEntry, initialTarget, initialTagsKey, parentEntryId, user?.id]);
  const legacyDraftKey = useMemo(
    () => draftKey.replace(JOURNAL_ENTRY_DRAFT_PREFIX_V2, JOURNAL_ENTRY_DRAFT_PREFIX),
    [draftKey],
  );

  useEffect(() => {
    if (!active) return;
    const label = initialEntry?.label;
    const initialValues: FormValues = {
      target: initialTarget,
      entryType: label === "quote" || label === "review" ? label : "thought",
      attribution: label === "quote" ? initialEntry?.attribution ?? "" : "",
      content: removeLegacyJournalMediaReferences(initialEntry?.content ?? ""),
      pageStart: preferInitialPageAndDate
        ? initialPageStart ? String(initialPageStart) : ""
        : "page_start" in (initialEntry ?? {}) && initialEntry?.page_start ? String(initialEntry.page_start) : initialPageStart ? String(initialPageStart) : "",
      noteDate: preferInitialPageAndDate
        ? initialNoteDate ?? getTodayLocalDate()
        : initialEntry?.entry_date ?? initialNoteDate ?? getTodayLocalDate(),
      tagDraft: "",
      tags: initialEntry ? visibleJournalTags(initialEntry.tags) : normalizeJournalTags(initialTags),
    };
    let savedDraft = readJournalEntryDraft(draftKey, initialTarget) ?? readJournalEntryDraft(legacyDraftKey, initialTarget);
    if (!savedDraft && !initialEntry && initialTarget.type === "Standalone" && !entity && !parentEntryId) {
      const oldKey = draftKey.replace(":create:Standalone:unselected:", ":create:Book:unselected:");
      const oldLegacyKey = oldKey.replace(JOURNAL_ENTRY_DRAFT_PREFIX_V2, JOURNAL_ENTRY_DRAFT_PREFIX);
      const oldDraft = readJournalEntryDraft(oldKey, LEGACY_GLOBAL_TARGET) ?? readJournalEntryDraft(oldLegacyKey, LEGACY_GLOBAL_TARGET);
      if (oldDraft) {
        savedDraft = { ...oldDraft, target: oldDraft.target.id ? oldDraft.target : initialTarget };
        writeJournalEntryDraft(draftKey, savedDraft, true);
        removeJournalEntryDraft(oldKey);
        removeJournalEntryDraft(oldLegacyKey);
      }
    }
    const draft = initialEntry && savedDraft?.content.trim() === "" && initialEntry.content.trim() !== ""
      ? null
      : savedDraft;

    draftSaveReadyRef.current = false;
    autosaveReadyRef.current = false;
    setAutosaveEntry(initialEntry);
    setAutosaveStatus(initialEntry ? "saved" : "idle");
    setAutosaveError(null);
    setMediaItems(initialEntry?.media ?? []);
    setMediaError(null);
    reset(draft ? {
      ...initialValues,
      ...draft,
      target: hideEntitySelector || lockTarget || parentEntryId || autoSave || (savedTarget && draft.target.type !== savedTarget.type)
        ? initialTarget
        : !savedTarget && !draft.target.id ? { type: "Standalone", id: "" } : draft.target,
      pageStart: initialEntry && preferInitialPageAndDate ? initialValues.pageStart : draft.pageStart,
      noteDate: initialEntry && preferInitialPageAndDate ? initialValues.noteDate : draft.noteDate,
    } : initialValues);
    const timeoutId = window.setTimeout(() => {
      draftSaveReadyRef.current = true;
      autosaveReadyRef.current = true;
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [active, autoSave, draftKey, hideEntitySelector, initialEntryResetKey, initialNoteDate, initialPageStart, initialTagsKey, initialTarget, legacyDraftKey, lockTarget, parentEntryId, preferInitialPageAndDate, reset]);

  useEffect(() => {
    if (!active || !draftSaveReadyRef.current || !draftKey) return;
    writeJournalEntryDraft(draftKey, formValues, Boolean(initialEntry));
  }, [active, draftKey, formValues, initialEntry]);

  function resetForm() {
    removeJournalEntryDraft(draftKey);
    setMediaItems([]);
    setMediaError(null);
    reset({
      target: initialTarget,
      entryType: "thought",
      attribution: "",
      content: "",
      pageStart: initialPageStart ? String(initialPageStart) : "",
      noteDate: initialNoteDate ?? getTodayLocalDate(),
      tagDraft: "",
      tags: normalizeJournalTags(initialTags),
    });
  }

  function handleCancel() {
    removeJournalEntryDraft(draftKey);
    onCancel();
  }

  function setEntryType(value: ManualJournalEntryType) {
    if (value === displayedEntryType) return;
    if (value !== "review") {
      if (tags.some(isJournalReviewTag)) {
        setValue("tags", tags.filter((tag) => !isJournalReviewTag(tag)), { shouldDirty: true });
      }
      if (isJournalReviewTag(tagDraft)) setValue("tagDraft", "", { shouldDirty: true });
    }
    setValue("entryType", value, { shouldDirty: true });
  }

  function addTag(tag: string) {
    if (!tag.trim()) return;
    const nextTags = normalizeJournalTags([...tags, tag]);
    setValue("tags", nextTags, { shouldDirty: true });
    setValue("tagDraft", "");
  }

  function removeTag(tag: string) {
    setValue(
      "tags",
      tags.filter((item) => journalTagKey(item) !== journalTagKey(tag)),
      { shouldDirty: true },
    );
  }

  async function saveJournalEntry(values: FormValues, entryOverride: ManualJournalEntryRecord | null, keepTarget = false) {
    if (!user) {
      setError("root", { message: "You must be signed in." });
      throw new Error("You must be signed in.");
    }
    const original = entryOverride ? getSavedEntryTarget(entryOverride) : undefined;
    const target = original && (targetLocked || keepTarget) ? original : values.target;
    if (target.type !== "Standalone" && !target.id) throw new Error("Choose a linked item.");
    if (original && target.type !== original.type) throw new Error("Choose an item of the original type.");

    const label: JournalEntryLabel = values.entryType === "thought" ? "note" : values.entryType;
    const fields = {
      label,
      attribution: label === "quote" ? values.attribution || undefined : undefined,
      content: removeLegacyJournalMediaReferences(values.content),
      tags: normalizeJournalTags([...values.tags, values.tagDraft, ...hiddenSystemTags]),
      pageStart: values.pageStart,
      noteDate: values.noteDate,
      isFavorite: entryOverride?.is_favorite,
    };
    let note: ManualJournalEntryRecord;

    if (entryOverride && original?.id !== target.id
      && ("book_id" in entryOverride || "series_id" in entryOverride || "author_id" in entryOverride)) {
      note = await reassignJournalThread(entryOverride, target.id, fields);
    } else if (target.type === "Standalone") {
      note = await saveStandaloneJournalEntry(
        { ...fields, ...(entryOverride ? {} : { parentEntryId }) },
        { id: entryOverride?.id, userId: user.id },
      );
    } else if (target.type === "Series") {
      note =
        entryOverride && "series_id" in entryOverride
          ? await updateSeriesJournalEntryRecord({
              noteId: entryOverride.id,
              ...fields,
            })
          : await createSeriesJournalEntryRecord({
              seriesId: target.id,
              userId: user.id,
              parentEntryId,
              ...fields,
            });
    } else if (target.type === "Author") {
      note =
        entryOverride && "author_id" in entryOverride
          ? await updateAuthorJournalEntryRecord({
              noteId: entryOverride.id,
              ...fields,
            })
          : await createAuthorJournalEntryRecord({
              authorId: target.id,
              userId: user.id,
              parentEntryId,
              ...fields,
            });
    } else {
      note =
        entryOverride && "book_id" in entryOverride
          ? await updateBookJournalEntryRecord({
              noteId: entryOverride.id,
              ...fields,
            })
          : await createBookJournalEntryRecord({
              bookId: target.id,
              userId: user.id,
              parentEntryId,
              ...fields,
            });
    }

    setAutosaveEntry(note);
    return note;
  }

  async function onSubmit(values: FormValues) {
    if (uploadingImage) return;
    try {
      const note = await saveJournalEntry(values, autosaveEntry ?? initialEntry);
      const noteWithMedia = { ...note, media: mediaItems };
      onSaved?.(noteWithMedia);
      onSubmitSaved?.(noteWithMedia);
      resetForm();
    } catch (submitError) {
      setError("root", {
        message: submitError instanceof Error ? submitError.message : "Failed to add note.",
      });
    }
  }

  useEffect(() => {
    if (!autoSave || !active || !autosaveReadyRef.current) return;
    if (!content.trim()) {
      setAutosaveStatus("idle");
      return;
    }
    if (formValues.target.type !== "Standalone" && !formValues.target.id) return;

    const signature = JSON.stringify({
      ...formValues,
      tags: normalizeJournalTags([...formValues.tags, formValues.tagDraft, ...hiddenSystemTags]),
      autosaveEntryId: autosaveEntry?.id ?? initialEntry?.id ?? null,
    });
    if (signature === autosaveSignatureRef.current) return;

    const timeoutId = window.setTimeout(() => {
      setAutosaveStatus("saving");
      setAutosaveError(null);
      saveJournalEntry(formValues, autosaveEntry ?? initialEntry)
        .then((note) => {
          autosaveSignatureRef.current = JSON.stringify({
            ...formValues,
            tags: normalizeJournalTags([...formValues.tags, formValues.tagDraft, ...hiddenSystemTags]),
            autosaveEntryId: note.id,
          });
          setAutosaveStatus("saved");
          removeJournalEntryDraft(draftKey);
          onSaved?.({ ...note, media: mediaItems });
        })
        .catch((saveError) => {
          setAutosaveStatus("error");
          setAutosaveError(saveError instanceof Error ? saveError.message : "Could not save this entry.");
        });
    }, 850);

    return () => window.clearTimeout(timeoutId);
  }, [active, autoSave, autosaveEntry, content, draftKey, formValues, hiddenSystemTags, initialEntry, onSaved]);

  function handleInlineEditorBlur() {
    if (autoSave && formRef.current?.contains(document.activeElement)) {
      return;
    }

    if (!autoSave) {
      onEditorBlur?.(autosaveEntry ?? initialEntry);
      return;
    }

    if (!content.trim()) {
      onEditorBlur?.(autosaveEntry ?? initialEntry);
      return;
    }

    setAutosaveStatus("saving");
    setAutosaveError(null);
    saveJournalEntry(formValues, autosaveEntry ?? initialEntry)
      .then((note) => {
        setAutosaveStatus("saved");
        removeJournalEntryDraft(draftKey);
        onSaved?.({ ...note, media: mediaItems });
        onEditorBlur?.({ ...note, media: mediaItems });
      })
      .catch((saveError) => {
        setAutosaveStatus("error");
        setAutosaveError(saveError instanceof Error ? saveError.message : "Could not save this entry.");
      });
  }

  function handleManualInlineSave() {
    if (!autoSave || !content.trim()) return;

    setAutosaveStatus("saving");
    setAutosaveError(null);
    saveJournalEntry(formValues, autosaveEntry ?? initialEntry)
      .then((note) => {
        autosaveSignatureRef.current = JSON.stringify({
          ...formValues,
          tags: normalizeJournalTags([...formValues.tags, formValues.tagDraft, ...hiddenSystemTags]),
          autosaveEntryId: note.id,
        });
        setAutosaveStatus("saved");
        removeJournalEntryDraft(draftKey);
        onSaved?.({ ...note, media: mediaItems });
        onSubmitSaved?.({ ...note, media: mediaItems });
      })
      .catch((saveError) => {
        setAutosaveStatus("error");
        setAutosaveError(saveError instanceof Error ? saveError.message : "Could not save this entry.");
      });
  }

  function updateSavedEntryMedia(
    nextMedia: JournalEntryMediaItem[],
    entryOverride?: ManualJournalEntryRecord | null,
  ) {
    const currentEntry = entryOverride ?? autosaveEntry ?? initialEntry;
    if (!currentEntry) return;
    const nextEntry = { ...currentEntry, media: nextMedia };
    setAutosaveEntry(nextEntry);
    onSaved?.(nextEntry);
  }

  async function handleImageSelected(file: File | undefined) {
    if (!file) return;

    if (!user) {
      setMediaError("You must be signed in.");
      return;
    }

    if (!content.trim()) {
      setMediaError("Write the journal entry text before adding an image.");
      return;
    }

    setUploadingImage(true);
    setMediaError(null);

    try {
      const note = await saveJournalEntry(formValues, autosaveEntry ?? initialEntry, true);
      setAutosaveEntry(note);
      onSaved?.(note);

      const uploaded = await uploadJournalImage({
        userId: user.id,
        journalEntrySource: sourceForJournalEntryRecord(note),
        journalEntryId: note.id,
        file,
        position: mediaItems.length + 1,
      });
      const nextMedia = sortJournalMedia([...(note.media ?? mediaItems), uploaded]);
      setMediaItems(nextMedia);
      updateSavedEntryMedia(nextMedia, note);
      removeJournalEntryDraft(draftKey);
    } catch (uploadError) {
      setMediaError(uploadError instanceof Error ? uploadError.message : "Could not add this image.");
    } finally {
      setUploadingImage(false);
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  }

  async function updateMediaItem(
    item: JournalEntryMediaItem,
    changes: Partial<Pick<JournalEntryMediaItem, "caption" | "position">>,
  ) {
    const nextItem = {
      ...item,
      ...changes,
    };
    const nextMedia = sortJournalMedia(
      mediaItems.map((mediaItem) => (mediaItem.id === item.id ? nextItem : mediaItem)),
    );
    setMediaItems(nextMedia);
    updateSavedEntryMedia(nextMedia);
    try {
      await updateJournalEntryMediaItem(nextItem);
    } catch (updateError) {
      setMediaError(updateError instanceof Error ? updateError.message : "Could not update this image.");
    }
  }

  function updateMediaCaptionDraft(itemId: string, caption: string) {
    setMediaItems((current) => current.map((mediaItem) => (
      mediaItem.id === itemId ? { ...mediaItem, caption } : mediaItem
    )));
  }

  async function handleMediaDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const previousMedia = mediaItems;
    const orderedMedia = sortJournalMedia(mediaItems);
    const oldIndex = orderedMedia.findIndex((item) => item.id === active.id);
    const newIndex = orderedMedia.findIndex((item) => item.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const nextMedia = arrayMove(orderedMedia, oldIndex, newIndex).map((item, index) => ({
      ...item,
      position: index + 1,
    }));

    setMediaItems(nextMedia);
    updateSavedEntryMedia(nextMedia);
    setMediaError(null);

    try {
      await Promise.all(
        nextMedia
          .filter((item) => previousMedia.find((previousItem) => previousItem.id === item.id)?.position !== item.position)
          .map((item) => updateJournalEntryMediaItem(item)),
      );
    } catch (reorderError) {
      setMediaItems(previousMedia);
      updateSavedEntryMedia(previousMedia);
      setMediaError(reorderError instanceof Error ? reorderError.message : "Could not reorder images.");
    }
  }

  async function removeMediaItem(item: JournalEntryMediaItem) {
    const nextMedia = mediaItems.filter((mediaItem) => mediaItem.id !== item.id);
    setMediaItems(nextMedia);
    updateSavedEntryMedia(nextMedia);
    try {
      await detachJournalEntryMediaItem(item);
    } catch (deleteError) {
      setMediaItems(mediaItems);
      updateSavedEntryMedia(mediaItems);
      setMediaError(deleteError instanceof Error ? deleteError.message : "Could not remove this image.");
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className={isCreationDialog ? "rj-book-form" : undefined}>
      <div className={isCreationDialog ? "rj-book-form" : isInline ? "border-y border-border/60 bg-background" : "rounded-lg border-0"}>
            {heading && (
              <div className="border-b border-border/60 px-4 py-3">
                <h3 className="text-sm font-medium">{heading}</h3>
              </div>
            )}
            <div className={isCreationDialog ? "rj-book-form-scroll" : isInline ? "p-3" : "p-4"}>
              {formIntro}
              <Label htmlFor="note-content" className="sr-only">
                Note content
              </Label>
              {isInline ? (
                <InlineMarkdownEditor
                  id="note-content"
                  value={content}
                  placeholder={displayedEntryType === "quote" ? "Write the quote..." : "Start writing..."}
                  minHeightClassName="min-h-32"
                  autoFocus={autoFocus}
                  entryLinkTargets={entryLinkTargets}
                  onBlur={handleInlineEditorBlur}
                  onChange={(nextContent) => setValue("content", nextContent, { shouldDirty: true, shouldValidate: true })}
                />
              ) : (
                <MarkdownEditor
                  id="note-content"
                  value={content}
                  placeholder={displayedEntryType === "quote" ? "Write the quote..." : "Start writing..."}
                  media={mediaItems}
                  entryLinkTargets={entryLinkTargets}
                  onChange={(nextContent) => setValue("content", nextContent, { shouldDirty: true, shouldValidate: true })}
                />
              )}
              {errors.content && <p className="mt-1 text-xs text-destructive">{errors.content.message}</p>}

              <section className="mt-5 border-t border-border/60 pt-4" aria-label="Entry details">
                <div className="space-y-4">
                  {!hideEntitySelector && (
                    <Controller
                      name="target"
                      control={control}
                      rules={{ validate: (target) => (target.type === "Standalone" || Boolean(target.id)) || "Choose a linked item." }}
                      render={({ field }) => (
                        <JournalEntryTargetPicker books={books} series={series} authors={authors}
                          restrictTo={restrictedTarget}
                          disabled={targetLocked || uploadingImage || isSubmitting}
                          value={field.value} onChange={field.onChange} searchRef={field.ref} error={errors.target?.message} />
                      )}
                    />
                  )}

                  <div className="rj-form-options-box">
                    <FormRadioOptions compact legend="Entry type" value={displayedEntryType} options={entryTypeOptions} onChange={setEntryType} />

                    {entryType === "quote" && (
                      <div className="space-y-1.5">
                        <Label htmlFor="note-attribution" className="text-xs">
                          Attribution
                        </Label>
                        <Input id="note-attribution" {...register("attribution")} placeholder="Speaker, character, or source" />
                      </div>
                    )}

                    <div className={cn("grid gap-4", !isReview && "sm:grid-cols-2")}>
                      {!isReview && (
                        <div className="space-y-1.5">
                          <Label htmlFor="note-page-start" className="text-xs">Page</Label>
                          <Input
                            id="note-page-start"
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            {...register("pageStart")}
                            placeholder="42"
                          />
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <Label htmlFor="note-date" className="text-xs">
                          Date
                        </Label>
                        <Input id="note-date" type="date" {...register("noteDate")} />
                      </div>
                    </div>

                    {!isReview && (
                      <div className="space-y-2">
                        <Label htmlFor={tagInputId} className="text-xs">Tags</Label>
                        <div className="flex flex-wrap items-center gap-2">
                          {tags.map((tag) => (
                            <span key={tag} className="inline-flex items-center gap-1 rounded-full border bg-muted px-2.5 py-1 text-xs font-medium">
                              {tag}
                              <button type="button" aria-label={`Remove ${tag}`} onClick={() => removeTag(tag)}>
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                          <div className="flex items-center gap-1 rounded-full border bg-background px-2 py-1">
                            <button type="button" aria-label="Add tag" disabled={!tagDraft.trim()}
                              className="shrink-0 rounded-full p-1 text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                              onClick={() => addTag(tagDraft)}>
                              <PlusCircle className="size-4" aria-hidden="true" />
                            </button>
                            <Input
                              {...register("tagDraft")}
                              id={tagInputId}
                              list={tagSuggestions.length ? `${tagInputId}-options` : undefined}
                              autoComplete="off"
                              placeholder="Add tag"
                              className="h-6 w-24 border-0 bg-transparent p-0 text-base shadow-none focus-visible:ring-0 md:text-xs"
                              onKeyDown={(event) => {
                                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                                  event.preventDefault();
                                  addTag(event.currentTarget.value);
                                }
                              }}
                            />
                          </div>
                        </div>
                        <datalist id={`${tagInputId}-options`}>
                          {tagSuggestions.map((tag) => <option key={tag} value={tag} />)}
                        </datalist>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              <section className="mt-5 space-y-3 border-t border-border/60 pt-4" aria-labelledby={imagesId}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 id={imagesId} className="text-sm font-medium">Images</h3>
                  <div className="flex items-center gap-2">
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(event) => void handleImageSelected(event.target.files?.[0])}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-2"
                      disabled={uploadingImage || isSubmitting || !content.trim()}
                      onClick={() => imageInputRef.current?.click()}
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      {uploadingImage ? "Adding..." : "Add image"}
                    </Button>
                  </div>
                </div>

                {mediaItems.length > 0 && (
                  <DndContext sensors={mediaSensors} collisionDetection={closestCenter} onDragEnd={(event) => void handleMediaDragEnd(event)}>
                    <SortableContext items={sortJournalMedia(mediaItems).map((item) => item.id)} strategy={verticalListSortingStrategy}>
                      <ul className="space-y-2" aria-label="Added images">
                        {sortJournalMedia(mediaItems).map((item) => (
                          <SortableJournalMediaRow
                            key={item.id}
                            item={item}
                            disabled={mediaDragDisabled}
                            onCaptionDraftChange={updateMediaCaptionDraft}
                            onCaptionSave={(mediaItem, caption) => void updateMediaItem(mediaItem, { caption })}
                            onRemove={(mediaItem) => void removeMediaItem(mediaItem)}
                          />
                        ))}
                      </ul>
                    </SortableContext>
                  </DndContext>
                )}
                {mediaError && <p className="text-xs text-destructive">{mediaError}</p>}
              </section>
            </div>

            {errors.root && <p className="px-4 pb-3 text-sm text-destructive">{errors.root.message}</p>}
            {isInline && autosaveError && <p className="px-4 pb-3 text-sm text-destructive">{autosaveError}</p>}

            {isInline && autoSave ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-background px-4 py-3 text-xs text-muted-foreground">
                <div>{footerStart}</div>
                <div className="flex items-center gap-3">
                  <span aria-live="polite">
                    {autosaveStatus === "saving" ? "Saving..." : autosaveStatus === "saved" ? "Saved" : autosaveStatus === "error" ? "Not saved" : ""}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 px-4 shadow-sm"
                    disabled={!content.trim() || autosaveStatus === "saving"}
                    onClick={handleManualInlineSave}
                  >
                    {autosaveStatus === "saving" ? "Saving..." : "Save"}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground" onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <SaveCancelBar
                mode={isCreationDialog ? "creation-dialog" : isInline ? "page" : "dialog"}
                onCancel={handleCancel}
                saving={isSubmitting}
                saveDisabled={uploadingImage || !content.trim()}
                saveLabel="Save"
                savingLabel="Saving..."
              >
                {footerStart}
              </SaveCancelBar>
            )}
      </div>
    </form>
  );
}

export default function AddJournalEntryDialog({
  open,
  onOpenChange,
  initialBookId = "",
  entity,
  initialEntry = null,
  parentEntryId = null,
  initialPageStart = null,
  initialNoteDate = null,
  initialTags = [],
  preferInitialPageAndDate = false,
  systemTags = [],
  replaceSystemTagPrefixes = [],
  entryLinkTargets,
  formIntro,
  focusContent = false,
  attachedNote = false,
  lockTarget = false,
  onSaved,
  onSubmitSaved,
  onCloseAutoFocus,
}: AddJournalEntryDialogProps) {
  function handleOpenChange(nextOpen: boolean) {
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <CreationDialogContent
        className={cn("rj-add-entry-dialog", attachedNote && "rj-add-note-dialog")}
        title={initialEntry ? "Edit journal entry" : attachedNote ? "Add note" : "Add journal entry"}
        description={initialEntry ? "Update this entry in your journal." : attachedNote
          ? "Write a note attached to this journal entry."
          : "Write a thought, quote, or review in your journal."}
        fitVisualViewport={attachedNote}
        showDescriptionInfo={Boolean(initialEntry)}
        icon={NotebookPen}
        onOpenAutoFocus={focusContent ? (event) => {
          const content = event.target instanceof HTMLElement
            ? event.target.querySelector<HTMLTextAreaElement>("textarea#note-content")
            : null;
          if (!content) return;
          event.preventDefault();
          content.focus();
          content.setSelectionRange(content.value.length, content.value.length);
        } : undefined}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <JournalEntryForm
          active={open}
          variant="creation-dialog"
          initialBookId={initialBookId}
          entity={entity}
          initialEntry={initialEntry}
          parentEntryId={parentEntryId}
          hideEntitySelector={attachedNote}
          lockTarget={lockTarget}
          initialPageStart={initialPageStart}
          initialNoteDate={initialNoteDate}
          initialTags={initialTags}
          preferInitialPageAndDate={preferInitialPageAndDate}
          systemTags={systemTags}
          replaceSystemTagPrefixes={replaceSystemTagPrefixes}
          entryLinkTargets={entryLinkTargets}
          formIntro={formIntro}
          onCancel={() => onOpenChange(false)}
          onSaved={(note) => {
            onSaved?.(note);
          }}
          onSubmitSaved={(note) => {
            onOpenChange(false);
            onSubmitSaved?.(note);
          }}
        />
      </CreationDialogContent>
    </Dialog>
  );
}
