import { FavoritePicker } from "@/components/profile/FavoritePicker";
import { favoriteFields, useFavoriteOptions } from "@/components/profile/FavoriteStats";
import { PageHeader } from "@/components/design/PageHeader";
import "@/components/redesign/book-form-dialog.css";
import LoadingIndicator from "@/components/LoadingIndicator";
import { createContext, useContext, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import {
  Library,
  Check,
  ChevronRight,
  CircleHelp,
  Copy,
  ImagePlus,
  KeyRound,
  Monitor,
  Plus,
  Shield,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { HeadingInfo } from "@/components/ui/heading-info";
import SetPasswordDialog from "@/components/SetPasswordDialog";
import SaveCancelBar from "@/components/SaveCancelBar";
import { SlidingIndicator } from "@/components/ui/sliding-indicator";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth, useProfile, useTheme, useUserSettings } from "@/context";
import { colorThemes, isDarkOnlyColorTheme, type ColorTheme } from "@/lib/colorThemes";
import { getErrorMessage } from "@/lib/profiles";
import { RELEASE_NOTES_EVENT } from "@/components/ReleaseNotesDialog";
import { supabase } from "@/lib/supabase";
import {
  DEFAULT_APPEARANCE_SETTINGS,
  DEFAULT_DISCOVER_SETTINGS,
  DEFAULT_LIBRARY_SETTINGS,
  DEFAULT_NOTIFICATION_SETTINGS,
  DEFAULT_PRIVACY_SETTINGS,
} from "@/lib/userSettings";
import type {
  ApiKeySummary,
  AppearanceSettings as AppearanceSettingsValues,
  RecommendationIntervalUnit,
  DuplicationPreference,
  LibrarySettings as LibrarySettingsValues,
  NotificationSettings as NotificationSettingsValues,
  PrivacySettings as PrivacySettingsValues,
} from "@/types";
import { resolveTimezone } from "@/lib/wrapUpReports";
import { getLatestReleaseNote, hasUnreadReleaseNote } from "@/lib/releaseNotes";
import { createApiKey, listApiKeys, revokeApiKey, type CreatedApiKey } from "@/lib/apiKeys";

export type SettingsTab =
  | "appearance"
  | "library"
  | "account-preferences"
  | "api-keys";

const profileLanguages = [
  "Afrikaans", "Arabic", "Bengali", "Bulgarian", "Catalan", "Chinese", "Croatian", "Czech",
  "Danish", "Dutch", "English", "Estonian", "Filipino", "Finnish", "French", "Georgian",
  "German", "Greek", "Hebrew", "Hindi", "Hungarian", "Icelandic", "Indonesian", "Irish",
  "Italian", "Japanese", "Korean", "Latvian", "Lithuanian", "Malay", "Norwegian", "Persian",
  "Polish", "Portuguese", "Romanian", "Russian", "Serbian", "Slovak", "Slovenian", "Spanish",
  "Swahili", "Swedish", "Tamil", "Thai", "Turkish", "Ukrainian", "Urdu", "Vietnamese", "Welsh",
];

const namedProfileTimezones = [
  { value: "Europe/Vienna", label: "MEZ / CET · Central European Time" },
  { value: "Europe/Athens", label: "EEZ / EET · Eastern European Time" },
  { value: "Europe/Lisbon", label: "WEZ / WET · Western European Time" },
  { value: "Europe/London", label: "GMT / BST · United Kingdom" },
  { value: "UTC", label: "UTC · Coordinated Universal Time" },
  { value: "America/New_York", label: "ET · Eastern Time (North America)" },
  { value: "America/Chicago", label: "CT · Central Time (North America)" },
  { value: "America/Denver", label: "MT · Mountain Time (North America)" },
  { value: "America/Los_Angeles", label: "PT · Pacific Time (North America)" },
];

function getProfileTimezones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: "timeZone") => string[] };
  const supported = intl.supportedValuesOf?.("timeZone") ?? [
    "America/Los_Angeles", "America/New_York", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore",
    "Asia/Tokyo", "Australia/Sydney", "Europe/London", "Europe/Paris", "Europe/Vienna",
  ];
  return [...new Set([...namedProfileTimezones.map(({ value }) => value), Intl.DateTimeFormat().resolvedOptions().timeZone, ...supported])].sort();
}

type ProfileSettingsForm = Record<(typeof favoriteFields)[number]["field" | "nameField"], string> & {
  display_name: string;
  username: string;
  bio: string;
  language: string;
  timezone: string;
};

type SelectOption<TValue extends string> = {
  value: TValue;
  label: string;
  swatch?: ColorTheme;
};

const APP_VERSION = "0.0.0";

const settingsTabs: Array<{
  value: SettingsTab;
  label: string;
  icon: LucideIcon;
}> = [
  { value: "account-preferences", label: "Account preferences", icon: Shield },
  { value: "appearance", label: "Appearance", icon: Monitor },
  { value: "library", label: "Library", icon: Library },
  { value: "api-keys", label: "API Keys", icon: KeyRound },
];

const legacyTabRedirects: Record<string, SettingsTab> = {
  account: "account-preferences",
  privacy: "account-preferences",
  reading: "library",
  discover: "library",
  recommendations: "library",
  notification: "account-preferences",
  notifications: "account-preferences",
};

const themeOptions = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] satisfies Array<SelectOption<AppearanceSettingsValues["theme"]>>;

const colorThemeOptions = colorThemes.map(({ value, label }) => ({ value, label, swatch: value }));

const duplicationPreferenceOptions = [
  { value: "ask", label: "Ask every time" },
  { value: "always", label: "Always duplicate" },
  { value: "never", label: "Never duplicate" },
] satisfies Array<SelectOption<DuplicationPreference>>;

function isSettingsTab(value: string | undefined): value is SettingsTab {
  return settingsTabs.some((tab) => tab.value === value);
}

function getSettingsTab(value: string | undefined): SettingsTab | null {
  if (!value) return "appearance";
  if (isSettingsTab(value)) return value;
  return legacyTabRedirects[value] ?? null;
}

function profileToSettingsForm(profile: ReturnType<typeof useProfile>["profile"]): ProfileSettingsForm {
  const fallbackName = [profile?.first_name, profile?.last_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");

  return {
    display_name: profile?.display_name ?? fallbackName,
    username: profile?.username ?? "",
    bio: profile?.bio ?? "",
    language: profile?.language ?? "",
    timezone: profile?.timezone ?? "",
    favorite_author_id: profile?.favorite_author_id ?? "",
    favorite_author_name: profile?.favorite_author_name ?? "",
    favorite_series_id: profile?.favorite_series_id ?? "",
    favorite_series_name: profile?.favorite_series_name ?? "",
    favorite_genre_id: profile?.favorite_genre_id ?? "",
    favorite_genre_name: profile?.favorite_genre_name ?? "",
    favorite_book_id: profile?.favorite_book_id ?? "",
    favorite_book_name: profile?.favorite_book_name ?? "",
  };
}

function cleanProfileSettingsForm(form: ProfileSettingsForm) {
  const username = form.username.trim().toLowerCase();

  return {
    display_name: form.display_name.trim() || undefined,
    username: username || undefined,
    bio: form.bio.trim() || undefined,
  };
}

function isValidUsername(username: string): boolean {
  return username === "" || /^[a-z0-9_]{3,30}$/.test(username);
}

const PanelSettingsHeading = createContext<string | null>(null);

function SettingsSection({
  title,
  description,
  children,
  loading = false,
  hideHeading = false,
  compact = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  loading?: boolean;
  hideHeading?: boolean;
  compact?: boolean;
}) {
  const panelHeading = useContext(PanelSettingsHeading);
  const showHeading = !hideHeading && panelHeading !== title.toLowerCase();

  return (
    <Card data-flat-panel-card className={compact ? "gap-1" : undefined}>
      {showHeading && <CardHeader>
        <div className="flex min-w-0 items-center gap-1">
          <CardTitle className="font-sans">{title}</CardTitle>
          {description && <HeadingInfo label={`More information about ${title}`}>{description}</HeadingInfo>}
        </div>
      </CardHeader>}
      <CardContent>{loading ? <LoadingIndicator label={`Loading ${title.toLowerCase()}…`} /> : children}</CardContent>
    </Card>
  );
}

function SettingsRows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-border rounded-lg border" data-flat-panel-rows>{children}</div>;
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-3 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="sm:justify-self-end">{children}</div>
    </div>
  );
}

function SelectSetting<TValue extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
  swatchMode = "light",
}: {
  value: TValue;
  options: Array<SelectOption<TValue>>;
  onChange: (value: TValue) => void;
  disabled?: boolean;
  label?: string;
  swatchMode?: "light" | "dark";
}) {
  return (
    <Select value={value} onValueChange={(nextValue) => onChange(nextValue as TValue)} disabled={disabled}>
      <SelectTrigger className="w-full sm:w-52" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.swatch && (
              <span
                aria-hidden="true"
                className="inline-block size-3 shrink-0 rounded-full border border-current bg-[var(--palette-primary,#98536f)]"
                data-color-theme={option.swatch}
                data-color-mode={isDarkOnlyColorTheme(option.swatch) ? "dark" : swatchMode}
              />
            )}
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ToggleSetting({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant={checked ? "default" : "outline"}
      size="sm"
      onClick={() => onChange(!checked)}
      disabled={disabled}
      aria-pressed={checked}
      className="w-full sm:w-28"
    >
      {checked ? "On" : "Off"}
    </Button>
  );
}

export function ProfileSettings() {
  const { profile, loading, error: profileError, saveProfile } = useProfile();
  const [timezones] = useState(getProfileTimezones);
  const favoriteOptions = useFavoriteOptions();
  const [form, setForm] = useState<ProfileSettingsForm>(() => profileToSettingsForm(profile));
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(profileToSettingsForm(profile));
  }, [profile]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreviewUrl(null);
      return;
    }

    const preview = URL.createObjectURL(avatarFile);
    setAvatarPreviewUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [avatarFile]);

  const currentAvatarUrl = removeAvatar ? null : avatarPreviewUrl ?? profile?.avatar_url?.trim() ?? null;
  const avatarAlt = profile?.display_name?.trim() || profile?.username?.trim() || "Profile avatar";

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setAvatarFile(file);
    setRemoveAvatar(false);
    event.target.value = "";
  }

  function handleRemoveAvatar() {
    setAvatarFile(null);
    setAvatarPreviewUrl(null);
    setRemoveAvatar(true);
    if (avatarInputRef.current) {
      avatarInputRef.current.value = "";
    }
  }

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanForm = cleanProfileSettingsForm(form);

    setSaving(true);
    setMessage(null);
    setError(null);

    if (!isValidUsername(cleanForm.username ?? "")) {
      setSaving(false);
      setError("Username must be 3-30 characters and use lowercase letters, numbers, or underscores.");
      return;
    }

    const language = form.language.trim();
    const timezone = form.timezone.trim();
    const timezoneChanged = timezone !== (profile?.timezone ?? "");
    if (timezoneChanged && timezone && resolveTimezone(timezone).timezoneFallback) {
      setSaving(false);
      setError("Enter a valid timezone, such as Europe/Vienna or UTC.");
      return;
    }

    try {
      const savedProfile = await saveProfile({
        ...Object.fromEntries(favoriteFields
          .flatMap(({ field, nameField }) => [field, nameField] as const)
          .filter((field) => form[field] !== (profile?.[field] ?? ""))
          .map((field) => [field, form[field] || null])),
        ...cleanForm,
        language: language !== (profile?.language ?? "") ? language || null : undefined,
        timezone: timezoneChanged ? timezone || null : undefined,
        avatar_file: avatarFile,
        remove_avatar: removeAvatar,
      });
      setForm(profileToSettingsForm(savedProfile));
      setAvatarFile(null);
      setAvatarPreviewUrl(null);
      setRemoveAvatar(false);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = "";
      }
      setMessage("Profile saved.");
    } catch (saveError) {
      setError(getErrorMessage(saveError, "Could not save profile."));
    } finally {
      setSaving(false);
    }
  }

  function cancelProfileEdit() {
    if (profile) setForm(profileToSettingsForm(profile));
    setAvatarFile(null);
    setAvatarPreviewUrl(null);
    setRemoveAvatar(false);
    if (avatarInputRef.current) avatarInputRef.current.value = "";
    setError(null);
    setMessage(null);
  }

  return (
    <form className="flex h-full min-h-0 flex-col" onSubmit={submitProfile}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4" data-profile-edit-fields>
        <SettingsSection title="Profile" hideHeading>
          <div className="space-y-4">
            {profileError && <p className="text-sm text-destructive">{profileError}</p>}

            <div className="grid gap-4 sm:grid-cols-[9rem_1fr] sm:items-start">
              <div className="space-y-2">
                <Label>Profile photo</Label>
                <div className="flex flex-col items-start gap-2">
                  <label className="group relative flex h-28 w-28 cursor-pointer items-center justify-center overflow-hidden rounded-xl border bg-muted shadow-sm">
                    {currentAvatarUrl ? (
                      <img src={currentAvatarUrl} alt={avatarAlt} className="h-full w-full object-cover" />
                    ) : (
                      <ImagePlus className="h-8 w-8 text-muted-foreground/50 transition-colors group-hover:text-muted-foreground/70" />
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                      <ImagePlus className="h-5 w-5 text-white" />
                    </div>
                    <Input
                      type="file"
                      accept="image/*"
                      ref={avatarInputRef}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      disabled={loading}
                      onChange={handleAvatarChange}
                    />
                  </label>
                  {(currentAvatarUrl || avatarFile || removeAvatar) && (
                    <Button type="button" variant="ghost" onClick={handleRemoveAvatar} className="gap-2 px-2" disabled={loading}>
                      <Trash2 className="h-4 w-4" />
                      Remove photo
                    </Button>
                  )}
                  <p className="text-xs text-muted-foreground">PNG, JPG, WEBP, or AVIF. Click the photo to upload.</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="display-name">Display name</Label>
                    <Input
                      id="display-name"
                      value={form.display_name}
                      disabled={loading}
                      onChange={(event) => setForm({ ...form, display_name: event.target.value })}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="username">Username</Label>
                    <Input
                      id="username"
                      value={form.username}
                      disabled={loading}
                      placeholder="martina_reads"
                      onChange={(event) => setForm({ ...form, username: event.target.value.toLowerCase() })}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {([
                    { field: "language", label: "Language", options: profileLanguages },
                    { field: "timezone", label: "Timezone", options: timezones },
                  ] as const).map(({ field, label, options }) => (
                    <div className="min-w-0 space-y-2" key={field}>
                      <Label htmlFor={`profile-${field}`}>{label}</Label>
                      <select
                        id={`profile-${field}`}
                        className="h-10 w-full rounded-md border bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                        value={form[field]}
                        disabled={loading || saving}
                        onChange={(event) => setForm((current) => ({ ...current, [field]: event.target.value }))}
                      >
                        <option value="">Not set</option>
                        {form[field] && !options.includes(form[field]) && <option value={form[field]}>{form[field]}</option>}
                        {field === "timezone" ? (
                          <>
                            <optgroup label="Common time zones">
                              {namedProfileTimezones.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                            </optgroup>
                            <optgroup label="Cities and regions">
                              {options.filter((option) => !namedProfileTimezones.some(({ value }) => option === value))
                                .map((option) => <option key={option} value={option}>{option}</option>)}
                            </optgroup>
                          </>
                        ) : options.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="bio">Bio</Label>
                  <Textarea
                    id="bio"
                    value={form.bio}
                    disabled={loading}
                    onChange={(event) => setForm({ ...form, bio: event.target.value })}
                  />
                </div>
              </div>
            </div>

            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold">Favorite Stats</legend>
              <p className="text-xs text-muted-foreground">Choose from your library or type your own favorite, then press Enter to add it.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {favoriteFields.map(({ field, nameField, label }) => {
                  const { choices, loading: choicesLoading } = favoriteOptions[field];
                  return (
                    <FavoritePicker
                      key={field}
                      label={`Favorite ${label.toLowerCase()}`}
                      choices={choices}
                      selected={form[field]}
                      customName={form[nameField]}
                      disabled={loading || choicesLoading || saving}
                      onSelect={(id, name) => setForm((current) => ({ ...current, [field]: id, [nameField]: name }))}
                    />
                  );
                })}
              </div>
            </fieldset>
          </div>
        </SettingsSection>
      </div>
      <SaveCancelBar
        mode="creation-dialog"
        onCancel={cancelProfileEdit}
        saving={saving}
        saveDisabled={loading}
        saveLabel="Save profile"
        savingLabel="Saving..."
      >
        {error && <p className="text-destructive" role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </SaveCancelBar>
    </form>
  );
}

function AppearanceSettings() {
  const { resolvedTheme } = useTheme();
  const { settings, loading, saving, error, saveSettingsSection } = useUserSettings();
  const appearance = settings?.appearance ?? DEFAULT_APPEARANCE_SETTINGS;
  const disabled = loading || saving;
  const darkOnly = isDarkOnlyColorTheme(appearance.color_theme);

  async function saveAppearance(update: Partial<AppearanceSettingsValues>) {
    try {
      await saveSettingsSection("appearance", update);
    } catch {
      // The settings provider restores the saved appearance and exposes the error.
    }
  }

  return (
    <SettingsSection
      title="Appearance"
      description="Controls for how the app looks and feels."
    >
      <div className="space-y-4">
        {error && <p className="text-sm text-destructive">{error}</p>}
        <SettingsRows>
          <SettingRow title="Color theme">
            <SelectSetting
              label="Color theme"
              value={appearance.color_theme}
              options={colorThemeOptions}
              swatchMode={resolvedTheme}
              disabled={disabled}
              onChange={(color_theme) => void saveAppearance({ color_theme })}
            />
          </SettingRow>
          <SettingRow title="Mode">
            <SelectSetting
              label="Mode"
              value={darkOnly ? "dark" : appearance.theme}
              options={darkOnly ? [{ value: "dark", label: "Dark only" }] : themeOptions}
              disabled={disabled || darkOnly}
              onChange={(theme) => void saveAppearance({ theme })}
            />
          </SettingRow>
        </SettingsRows>
      </div>
    </SettingsSection>
  );
}

function LibrarySettings() {
  const { settings, loading, saving, error, saveSettingsSection } = useUserSettings();
  const library = settings?.library ?? DEFAULT_LIBRARY_SETTINGS;
  const disabled = loading || saving;

  function saveLibrary(update: Partial<LibrarySettingsValues>) {
    return saveSettingsSection("library", update);
  }

  return (
    <SettingsSection title="Library" description="Choose what to copy when duplicating a book, author, or series.">
      {error && <p className="mb-3 text-sm text-destructive">{error}</p>}
      <SettingsRows>
        <SettingRow title="Duplicate journal entries">
          <SelectSetting
            value={library.duplicate_journal_entries}
            options={duplicationPreferenceOptions}
            disabled={disabled}
            onChange={(duplicate_journal_entries) => void saveLibrary({ duplicate_journal_entries })}
          />
        </SettingRow>
        <SettingRow title="Duplicate linked books">
          <SelectSetting
            value={library.duplicate_books}
            options={duplicationPreferenceOptions}
            disabled={disabled}
            onChange={(duplicate_books) => void saveLibrary({ duplicate_books })}
          />
        </SettingRow>
      </SettingsRows>
    </SettingsSection>
  );
}

function NotificationSettings() {
  const { settings, loading, saving, error, saveSettingsSection } = useUserSettings();
  const notifications = settings?.notifications ?? DEFAULT_NOTIFICATION_SETTINGS;
  const disabled = loading || saving;

  function saveNotifications(update: Partial<NotificationSettingsValues>) {
    return saveSettingsSection("notifications", update);
  }

  return (
    <SettingsSection title="Notifications">
      <div className="space-y-4">
        {error && <p className="text-sm text-destructive">{error}</p>}
        <SettingsRows>
          <SettingRow
            title="Chat notifications"
            description="Show a red dot on your profile picture and Messages when you have unread chats."
          >
            <ToggleSetting
              checked={notifications.chat_notifications}
              disabled={disabled}
              onChange={(chat_notifications) =>
                void saveNotifications({ chat_notifications })
              }
            />
          </SettingRow>
        </SettingsRows>
      </div>
    </SettingsSection>
  );
}

function RecommendationsSettings() {
  const { settings, loading, saving, error, saveSettingsSection } = useUserSettings();
  const discover = settings?.discover ?? DEFAULT_DISCOVER_SETTINGS;
  const disabled = loading || saving;
  const [intervalInput, setIntervalInput] = useState(String(discover.reload_interval_number));

  useEffect(() => {
    setIntervalInput(String(discover.reload_interval_number));
  }, [discover.reload_interval_number]);

  function intervalMaximum(unit: RecommendationIntervalUnit) {
    return unit === "day" ? 30 : unit === "week" ? 4 : 1;
  }

  async function saveInterval(number = Number(intervalInput), unit = discover.reload_interval_unit) {
    const value = Math.max(1, Math.min(intervalMaximum(unit), Math.round(number || 1)));
    setIntervalInput(String(value));
    await saveSettingsSection("discover", {
      reload_interval_number: value,
      reload_interval_unit: unit,
    });
  }

  return (
    <SettingsSection title="Recommendations" compact>
      <div className="space-y-4">
        {error && <p className="text-sm text-destructive">{error}</p>}
        <SettingsRows>
          <SettingRow title="Reload interval" description="Refresh recommendations when you open Home after this amount of time.">
            <div className="flex items-center gap-2">
              <Input
                aria-label="Reload interval number"
                type="number"
                min={1}
                max={intervalMaximum(discover.reload_interval_unit)}
                className="w-20"
                value={intervalInput}
                disabled={disabled}
                onChange={(event) => setIntervalInput(event.target.value)}
                onBlur={() => void saveInterval()}
              />
              <Select
                value={discover.reload_interval_unit}
                disabled={disabled}
                onValueChange={(unit) => void saveInterval(Number(intervalInput), unit as RecommendationIntervalUnit)}
              >
                <SelectTrigger className="w-28" aria-label="Reload interval unit"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="day">day</SelectItem>
                  <SelectItem value="week">week</SelectItem>
                  <SelectItem value="month">month</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </SettingRow>
        </SettingsRows>
      </div>
    </SettingsSection>
  );
}

function formatApiKeyDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function ApiKeysSettings() {
  const { user } = useAuth();
  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [keyToRevoke, setKeyToRevoke] = useState<ApiKeySummary | null>(null);
  const [revoking, setRevoking] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadKeys() {
      setLoading(true);
      setError(null);

      try {
        const nextKeys = await listApiKeys();
        if (active) setKeys(nextKeys);
      } catch (loadError) {
        if (active) setError(getErrorMessage(loadError, "Could not load API keys."));
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadKeys();
    return () => {
      active = false;
    };
  }, []);

  function handleCreateOpenChange(open: boolean) {
    setCreateOpen(open);
    if (!open) {
      setKeyName("");
      setCreateError(null);
    }
  }

  function handleCreatedKeyOpenChange(open: boolean) {
    if (!open) {
      setCreatedKey(null);
      setCopyMessage(null);
    }
  }

  async function submitCreateKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      setCreateError("You must be signed in to create an API key.");
      return;
    }

    setCreating(true);
    setCreateError(null);

    try {
      const newKey = await createApiKey(user.id, keyName);
      setKeys((current) => [newKey.key, ...current]);
      setCreateOpen(false);
      setKeyName("");
      setCreatedKey(newKey);
    } catch (createKeyError) {
      setCreateError(getErrorMessage(createKeyError, "Could not create API key."));
    } finally {
      setCreating(false);
    }
  }

  async function copyCreatedKey() {
    if (!createdKey) return;

    setCopyMessage(null);
    try {
      await navigator.clipboard.writeText(createdKey.rawKey);
      setCopyMessage("Copied to clipboard.");
    } catch {
      setCopyMessage("Could not copy automatically. Select the key and copy it manually.");
    }
  }

  async function confirmRevoke() {
    if (!keyToRevoke) return;

    setRevoking(true);
    setError(null);

    try {
      await revokeApiKey(keyToRevoke.id);
      setKeys((current) => current.filter((key) => key.id !== keyToRevoke.id));
      setKeyToRevoke(null);
    } catch (revokeError) {
      setError(getErrorMessage(revokeError, "Could not revoke API key."));
    } finally {
      setRevoking(false);
    }
  }

  return (
    <>
      <SettingsSection
        title="API keys"
        description="Create credentials for the Reading Journal programmatic API."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-2xl text-sm text-muted-foreground">
              API keys work like passwords for apps and shortcuts. Keep them private and revoke a key if you no longer use it.
            </p>
            <Button type="button" onClick={() => setCreateOpen(true)} disabled={loading || !user}>
              <Plus className="mr-2 h-4 w-4" />
              Create key
            </Button>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          {loading ? (
            <LoadingIndicator variant="inline" label="Loading API keys…" />
          ) : keys.length === 0 ? (
            <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
              You have not created any API keys yet.
            </div>
          ) : (
            <SettingsRows>
              {keys.map((key) => (
                <SettingRow
                  key={key.id}
                  title={key.name}
                  description={`${key.key_prefix}… · Created ${formatApiKeyDate(key.created_at)} · ${key.last_used_at ? `Last used ${formatApiKeyDate(key.last_used_at)}` : "Never used"}`}
                >
                  <Button type="button" variant="outline" size="sm" onClick={() => setKeyToRevoke(key)}>
                    Revoke
                  </Button>
                </SettingRow>
              ))}
            </SettingsRows>
          )}
        </div>
      </SettingsSection>

      <Dialog open={createOpen} onOpenChange={handleCreateOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle info="Give this key a recognizable name, such as “Phone shortcut” or “Desktop script”.">Create API key</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={submitCreateKey}>
            <div className="space-y-2">
              <Label htmlFor="api-key-name">Key name</Label>
              <Input
                id="api-key-name"
                value={keyName}
                onChange={(event) => setKeyName(event.target.value)}
                placeholder="Phone shortcut"
                autoFocus
                disabled={creating}
              />
              {createError && <p className="text-sm text-destructive">{createError}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleCreateOpenChange(false)} disabled={creating}>
                Cancel
              </Button>
              <Button type="submit" disabled={creating || !keyName.trim()}>
                {creating ? "Creating…" : "Create key"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(createdKey)} onOpenChange={handleCreatedKeyOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copy your API key now</DialogTitle>
            <DialogDescription>
              Copy this now — you won’t be able to see it again after closing this dialog.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="created-api-key">API key</Label>
            <Input id="created-api-key" value={createdKey?.rawKey ?? ""} readOnly onFocus={(event) => event.currentTarget.select()} />
            {copyMessage && <p className="text-sm text-muted-foreground">{copyMessage}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleCreatedKeyOpenChange(false)}>
              I copied it
            </Button>
            <Button type="button" onClick={() => void copyCreatedKey()}>
              {copyMessage === "Copied to clipboard." ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
              Copy key
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(keyToRevoke)} onOpenChange={(open) => !open && setKeyToRevoke(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke API key?</DialogTitle>
            <DialogDescription>
              {keyToRevoke ? `“${keyToRevoke.name}” will stop working immediately. This cannot be undone.` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="destructive" onClick={() => void confirmRevoke()} disabled={revoking}>
              {revoking ? "Revoking…" : "Revoke key"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setKeyToRevoke(null)} disabled={revoking}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PrivacySettings() {
  const { settings, loading, saving, error, saveSettingsSection } = useUserSettings();
  const privacy = settings?.privacy ?? DEFAULT_PRIVACY_SETTINGS;
  const disabled = loading || saving;

  function savePrivacy(update: Partial<PrivacySettingsValues>) {
    return saveSettingsSection("privacy", update);
  }

  return (
    <SettingsSection
      title="Privacy"
    >
      <div className="space-y-4">
        {error && <p className="text-sm text-destructive">{error}</p>}
        <SettingsRows>
          <SettingRow
            title="Share Favorite Stats"
            description="Let other signed-in readers see the favorite author, series, genre, and book you select."
          >
            <ToggleSetting
              checked={privacy.share_favorite_stats}
              disabled={disabled}
              onChange={(share_favorite_stats) => void savePrivacy({ share_favorite_stats }).catch(() => undefined)}
            />
          </SettingRow>
          <SettingRow
            title="Save receipts"
            description="Let people see when you save an attachment they sent you."
          >
            <ToggleSetting
              checked={privacy.chat_save_receipts}
              disabled={disabled}
              onChange={(chat_save_receipts) =>
                void savePrivacy({ chat_save_receipts })
              }
            />
          </SettingRow>
        </SettingsRows>
      </div>
    </SettingsSection>
  );
}

function AccountSettings() {
  const { user } = useAuth();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [email, setEmail] = useState(user?.email ?? "");
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailMessage, setEmailMessage] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  useEffect(() => {
    setEmail(user?.email ?? "");
  }, [user?.email]);

  async function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailSaving(true);
    setEmailMessage(null);
    setEmailError(null);

    try {
      const nextEmail = email.trim();
      if (!nextEmail) throw new Error("Email is required.");
      const { error: updateError } = await supabase.auth.updateUser({ email: nextEmail });
      if (updateError) throw updateError;
      setEmailMessage("Check your inbox to confirm the email change.");
    } catch (updateError) {
      setEmailError(getErrorMessage(updateError, "Could not update email."));
    } finally {
      setEmailSaving(false);
    }
  }

  return (
    <SettingsSection title="Security">
      <div className="space-y-4">
        <form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={submitEmail}>
          <div className="space-y-2">
            <Label htmlFor="account-email">Email</Label>
            <Input
              id="account-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            {emailMessage && <p className="text-sm text-muted-foreground">{emailMessage}</p>}
            {emailError && <p className="text-sm text-destructive">{emailError}</p>}
          </div>
          <Button
            type="submit"
            variant="outline"
            disabled={emailSaving || email.trim() === (user?.email ?? "")}
            className="self-end"
          >
            {emailSaving ? "Saving..." : "Change email"}
          </Button>
        </form>

        <SetPasswordDialog
          open={passwordOpen}
          onOpenChange={setPasswordOpen}
          trigger={<Button type="button" variant="outline">
            <KeyRound className="mr-2 h-4 w-4" aria-hidden="true" />
            Change password
          </Button>}
        />
      </div>
    </SettingsSection>
  );
}

export function AboutSettings({ onOpenChangelog }: { onOpenChangelog: () => void }) {
  const { settings, loading } = useUserSettings();
  const latestReleaseNote = getLatestReleaseNote();
  const showReleaseNotes = !loading && hasUnreadReleaseNote(settings?.last_seen_release_note_version);

  return (
    <SettingsSection
      title="About"
      hideHeading
    >
      <SettingsRows>
        <SettingRow title="App version">
          <span className="text-sm text-muted-foreground">
            {APP_VERSION}
            {showReleaseNotes ? ` · update ${latestReleaseNote.version} available` : ""}
          </span>
        </SettingRow>
        <SettingRow title="Changelog">
          <Button type="button" variant="outline" size="sm" onClick={onOpenChangelog}>Open changelog</Button>
        </SettingRow>
        {showReleaseNotes && (
          <SettingRow title="What's new">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.dispatchEvent(new Event(RELEASE_NOTES_EVENT))}
            >
              Open release notes
            </Button>
          </SettingRow>
        )}
        <SettingRow title="Documentation">
          <Button type="button" variant="outline" size="sm" disabled>
            Open docs
          </Button>
        </SettingRow>
        <SettingRow title="GitHub">
          <Button type="button" variant="outline" size="sm" disabled>
            Open GitHub
          </Button>
        </SettingRow>
        <SettingRow title="Report bug">
          <Button type="button" variant="outline" size="sm" disabled>
            Report bug
          </Button>
        </SettingRow>
        <SettingRow title="Feature requests">
          <Button type="button" variant="outline" size="sm" disabled>
            Request feature
          </Button>
        </SettingRow>
        <SettingRow title="Licenses">
          <Button type="button" variant="outline" size="sm" disabled>
            View licenses
          </Button>
        </SettingRow>
      </SettingsRows>
    </SettingsSection>
  );
}

export function SettingsTabContent({ tab, embedded = false }: { tab: SettingsTab; embedded?: boolean }) {
  const panelHeading = embedded ? settingsTabs.find(({ value }) => value === tab)?.label.toLowerCase() ?? null : null;
  return (
    <PanelSettingsHeading.Provider value={panelHeading}>
      <SettingsTabBody tab={tab} />
    </PanelSettingsHeading.Provider>
  );
}

function SettingsTabBody({ tab }: { tab: SettingsTab }) {
  const { loading: settingsLoading } = useUserSettings();
  const waiting = settingsLoading && tab !== "api-keys";
  if (waiting) {
    const section = settingsTabs.find((item) => item.value === tab)!;
    return (
      <SettingsSection title={section.label}>
        <LoadingIndicator label={`Loading ${section.label.toLowerCase()} settings…`} />
      </SettingsSection>
    );
  }
  if (tab === "appearance") return <AppearanceSettings />;
  if (tab === "library") return (
    <div className="space-y-5">
      <LibrarySettings />
      <RecommendationsSettings />
    </div>
  );
  if (tab === "account-preferences") return (
    <div className="space-y-5">
      <PrivacySettings />
      <AccountSettings />
      <NotificationSettings />
    </div>
  );
  return <ApiKeysSettings />;
}

export function SettingsPanel({ onSelect }: { onSelect: (tab: SettingsTab, label: string) => void }) {
  return (
    <nav aria-label="Settings sections" className="space-y-1">
      {settingsTabs.map(({ value, label, icon: Icon }) => (
        <Button
          key={value}
          type="button"
          variant="ghost"
          className="h-12 w-full justify-start gap-3 rounded-xl px-4"
          onClick={() => onSelect(value, label)}
        >
          <Icon aria-hidden="true" />
          {label}
          <ChevronRight className="ml-auto" aria-hidden="true" />
        </Button>
      ))}
    </nav>
  );
}

function SettingsTabs({ activeTab }: { activeTab: SettingsTab }) {
  return (
    <nav
      className="-mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6 md:mx-0 md:px-0"
      aria-label="Settings sections"
    >
      <div className="rj-tab-track rj-settings-tabs flex min-w-max gap-1 rounded-lg bg-muted p-1 md:min-w-0">
        <SlidingIndicator />
        {settingsTabs.map(({ value, label, icon: Icon }) => {
          const active = value === activeTab;

          return (
            <Button
              key={value}
              type="button"
              variant="ghost"
              size="sm"
              asChild
              className="flex-1 justify-center"
            >
              <Link to={`/settings/${value}`} aria-current={active ? "page" : undefined}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </Link>
            </Button>
          );
        })}
      </div>
    </nav>
  );
}

export default function Settings() {
  const { tab } = useParams();
  const activeTab = getSettingsTab(tab);

  if (!activeTab) {
    return <Navigate to="/settings/appearance" replace />;
  }

  if (tab !== activeTab) {
    return <Navigate to={`/settings/${activeTab}`} replace />;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title="Settings" info="Manage appearance, library defaults, reading recommendations, and account preferences."
        action={<Button asChild variant="outline" size="sm">
          <Link to="/help"><CircleHelp aria-hidden="true" />Help</Link>
        </Button>}
      />

      <SettingsTabs activeTab={activeTab} />

      <section>
        <SettingsTabContent tab={activeTab} />
      </section>
    </div>
  );
}
