import { parseColorTheme } from "./colorThemes";
import { supabase } from "./supabase";
import type {
  AppearanceSettings,
  BackupSettings,
  CollectionSettings,
  DiscoverSettings,
  LibrarySettings,
  NotificationSettings,
  PrivacySettings,
  ReadingSettings,
  UserSettings,
  UserSettingsSections,
  UserSettingsUpdate,
} from "@/types";

type SettingsSectionKey = keyof UserSettingsSections;

type UserSettingsRow = {
  user_id: string;
  appearance: unknown;
  reading: unknown;
  library: unknown;
  collections: unknown;
  notifications: unknown;
  privacy: unknown;
  backup: unknown;
  discover: unknown;
  last_seen_release_note_version: string | null;
  created_at: string;
  updated_at: string;
};

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  theme: "system",
  color_theme: "current",
  accent_color: "default",
  compact_mode: false,
  reduced_animations: false,
  book_cover_style: "rounded",
  corner_radius: "medium",
  font_size: "medium",
  density: "comfortable",
};

export const DEFAULT_READING_SETTINGS: ReadingSettings = {
  default_reading_status: "To Read",
  reading_pace_calculation: "recent_logs",
  progress_display: "percentage",
  reading_streak_enabled: true,
  reading_streak_goal_days: 7,
  auto_finish_books: true,
  estimated_completion_dates: true,
  journal_filter_defaults: {
    show_quotes: true,
    show_thoughts: true,
    show_automatic: true,
    show_from_books: true,
  },
};

export const DEFAULT_LIBRARY_SETTINGS: LibrarySettings = {
  default_sorting: "recently_added",
  default_view: "grid",
  default_filters: {},
  show_unfinished_series_first: true,
  hide_completed_books: false,
  show_reading_statistics: true,
  duplicate_journal_entries: "ask",
  duplicate_books: "ask",
};

export const DEFAULT_COLLECTION_SETTINGS: CollectionSettings = {
  collection_visibility: "private",
  automatic_collections: true,
  smart_collections: true,
  collection_behavior: "manual_and_smart",
};

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  reading_reminders: false,
  weekly_summary: false,
  daily_goal_reminders: false,
  chat_notifications: true,
  goal_completion_notifications: true,
  friend_activity_notifications: false,
  new_follower_notifications: false,
};

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  share_favorite_stats: true,
  private_account: true,
  show_reading_activity: false,
  show_reading_statistics_publicly: false,
  show_reading_goals_publicly: false,
  chat_save_receipts: true,
  allow_followers: false,
  blocked_users: [],
};

export const DEFAULT_BACKUP_SETTINGS: BackupSettings = {
  automatic_backups: false,
  backup_frequency: "manual",
  last_backup_at: null,
};

export const DEFAULT_DISCOVER_SETTINGS: DiscoverSettings = {
  reload_interval_number: 2,
  reload_interval_unit: "day",
  hide_disliked_recommendations: false,
  recommendation_count: 6,
};

export const DEFAULT_SETTINGS_SECTIONS: UserSettingsSections = {
  appearance: DEFAULT_APPEARANCE_SETTINGS,
  reading: DEFAULT_READING_SETTINGS,
  library: DEFAULT_LIBRARY_SETTINGS,
  collections: DEFAULT_COLLECTION_SETTINGS,
  notifications: DEFAULT_NOTIFICATION_SETTINGS,
  privacy: DEFAULT_PRIVACY_SETTINGS,
  backup: DEFAULT_BACKUP_SETTINGS,
  discover: DEFAULT_DISCOVER_SETTINGS,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function mergeSection<TSection extends object>(
  defaults: TSection,
  stored: unknown,
  update?: Partial<TSection>,
): TSection {
  const storedValues = isRecord(stored) ? stored : {};
  return {
    ...defaults,
    ...storedValues,
    ...update,
  } as TSection;
}

function normalizeReadingSettings(settings: ReadingSettings): ReadingSettings {
  const clean = { ...settings } as ReadingSettings & Record<string, unknown>;
  delete clean.acquired_wishlist_book_deletion;
  return {
    ...clean,
    default_reading_status: settings.default_reading_status === "Wishlist" ? "To Read" : settings.default_reading_status,
    journal_filter_defaults: {
      ...DEFAULT_READING_SETTINGS.journal_filter_defaults,
      ...(isRecord(settings.journal_filter_defaults) ? settings.journal_filter_defaults : {}),
    },
  };
}

function normalizeLibrarySettings(settings: LibrarySettings): LibrarySettings {
  const storedDefaultView = String(settings.default_view);
  const duplicateJournalEntries = ["ask", "always", "never"].includes(settings.duplicate_journal_entries)
    ? settings.duplicate_journal_entries
    : DEFAULT_LIBRARY_SETTINGS.duplicate_journal_entries;
  const duplicateBooks = ["ask", "always", "never"].includes(settings.duplicate_books)
    ? settings.duplicate_books
    : DEFAULT_LIBRARY_SETTINGS.duplicate_books;

  if (storedDefaultView === "compact") {
    return { ...settings, default_view: "grid", duplicate_journal_entries: duplicateJournalEntries, duplicate_books: duplicateBooks };
  }

  if (!["grid", "list"].includes(storedDefaultView)) {
    return { ...settings, default_view: DEFAULT_LIBRARY_SETTINGS.default_view, duplicate_journal_entries: duplicateJournalEntries, duplicate_books: duplicateBooks };
  }

  return { ...settings, duplicate_journal_entries: duplicateJournalEntries, duplicate_books: duplicateBooks };
}

export function normalizeDiscoverSettings(settings: DiscoverSettings): DiscoverSettings {
  const unit = ["day", "week", "month"].includes(settings.reload_interval_unit)
    ? settings.reload_interval_unit
    : DEFAULT_DISCOVER_SETTINGS.reload_interval_unit;
  const inputNumber = Number(settings.reload_interval_number);
  const maxForUnit = unit === "day" ? 30 : unit === "week" ? 4 : 1;
  const intervalNumber = Number.isFinite(inputNumber)
    ? Math.min(maxForUnit, Math.max(1, Math.round(inputNumber)))
    : Math.min(maxForUnit, DEFAULT_DISCOVER_SETTINGS.reload_interval_number);
  const count = Number(settings.recommendation_count);
  return {
    reload_interval_number: intervalNumber,
    reload_interval_unit: unit,
    hide_disliked_recommendations: Boolean(settings.hide_disliked_recommendations),
    recommendation_count: Number.isFinite(count)
      ? Math.min(12, Math.max(3, Math.round(count)))
      : DEFAULT_DISCOVER_SETTINGS.recommendation_count,
  };
}

async function getCurrentUserId(): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) throw error;
  if (!user) throw new Error("You must be signed in.");
  return user.id;
}

function normalizeAppearanceSettings(settings: AppearanceSettings): AppearanceSettings {
  return {
    ...settings,
    theme: settings.theme === "light" || settings.theme === "dark" ? settings.theme : "system",
    color_theme: parseColorTheme(settings.color_theme),
  };
}

function normalizeSettings(row: UserSettingsRow): UserSettings {
  return {
    user_id: row.user_id,
    appearance: normalizeAppearanceSettings(mergeSection(DEFAULT_APPEARANCE_SETTINGS, row.appearance)),
    reading: normalizeReadingSettings(mergeSection(DEFAULT_READING_SETTINGS, row.reading)),
    library: normalizeLibrarySettings(mergeSection(DEFAULT_LIBRARY_SETTINGS, row.library)),
    collections: mergeSection(DEFAULT_COLLECTION_SETTINGS, row.collections),
    notifications: mergeSection(DEFAULT_NOTIFICATION_SETTINGS, row.notifications),
    privacy: mergeSection(DEFAULT_PRIVACY_SETTINGS, row.privacy),
    backup: mergeSection(DEFAULT_BACKUP_SETTINGS, row.backup),
    discover: normalizeDiscoverSettings(mergeSection(DEFAULT_DISCOVER_SETTINGS, row.discover)),
    last_seen_release_note_version: row.last_seen_release_note_version ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function toSettingsPayload(settings: UserSettings): UserSettingsSections & { user_id: string } {
  return {
    user_id: settings.user_id,
    appearance: settings.appearance,
    reading: settings.reading,
    library: settings.library,
    collections: settings.collections,
    notifications: settings.notifications,
    privacy: settings.privacy,
    backup: settings.backup,
    discover: settings.discover,
  };
}

export function mergeUserSettings(
  settings: UserSettings,
  update: UserSettingsUpdate,
): UserSettings {
  return {
    ...settings,
    appearance: normalizeAppearanceSettings(mergeSection(DEFAULT_APPEARANCE_SETTINGS, settings.appearance, update.appearance)),
    reading: normalizeReadingSettings(mergeSection(DEFAULT_READING_SETTINGS, settings.reading, update.reading)),
    library: normalizeLibrarySettings(
      mergeSection(DEFAULT_LIBRARY_SETTINGS, settings.library, update.library),
    ),
    collections: mergeSection(DEFAULT_COLLECTION_SETTINGS, settings.collections, update.collections),
    notifications: mergeSection(
      DEFAULT_NOTIFICATION_SETTINGS,
      settings.notifications,
      update.notifications,
    ),
    privacy: mergeSection(DEFAULT_PRIVACY_SETTINGS, settings.privacy, update.privacy),
    backup: mergeSection(DEFAULT_BACKUP_SETTINGS, settings.backup, update.backup),
    discover: normalizeDiscoverSettings(mergeSection(DEFAULT_DISCOVER_SETTINGS, settings.discover, update.discover)),
  };
}

export async function getMySettings(): Promise<UserSettings> {
  const userId = await getCurrentUserId();
  const { data, error } = await supabase
    .from("user_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  if (data) return normalizeSettings(data as UserSettingsRow);

  const { data: insertedData, error: insertError } = await supabase
    .from("user_settings")
    .insert({ user_id: userId })
    .select("*")
    .single();

  if (insertError) throw insertError;
  return normalizeSettings(insertedData as UserSettingsRow);
}

export async function upsertMySettings(update: UserSettingsUpdate): Promise<UserSettings> {
  const currentSettings = await getMySettings();
  const nextSettings = mergeUserSettings(currentSettings, update);
  const { data, error } = await supabase
    .from("user_settings")
    .upsert(toSettingsPayload(nextSettings), { onConflict: "user_id" })
    .select("*")
    .single();

  if (error) throw error;
  return normalizeSettings(data as UserSettingsRow);
}

export async function markReleaseNoteAsSeen(
  version: string,
): Promise<UserSettings> {
  const userId = await getCurrentUserId();
  const { data, error } = await supabase
    .from("user_settings")
    .update({ last_seen_release_note_version: version })
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error) throw error;
  return normalizeSettings(data as UserSettingsRow);
}

export function buildSectionUpdate<Key extends SettingsSectionKey>(
  section: Key,
  values: Partial<UserSettingsSections[Key]>,
): UserSettingsUpdate {
  return {
    [section]: values,
  } as UserSettingsUpdate;
}
