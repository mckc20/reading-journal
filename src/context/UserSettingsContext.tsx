import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import {
  buildSectionUpdate,
  getMySettings,
  markReleaseNoteAsSeen,
  upsertMySettings,
} from "@/lib/userSettings";
import { getErrorMessage } from "@/lib/profiles";
import type {
  UserSettings,
  UserSettingsSections,
  UserSettingsUpdate,
} from "@/types";

interface UserSettingsContextValue {
  settings: UserSettings | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  refreshSettings: () => Promise<UserSettings | null>;
  saveSettings: (update: UserSettingsUpdate) => Promise<UserSettings>;
  saveSettingsSection: <Key extends keyof UserSettingsSections>(
    section: Key,
    values: Partial<UserSettingsSections[Key]>,
  ) => Promise<UserSettings>;
  markReleaseNoteSeen: (version: string) => Promise<UserSettings>;
}

const UserSettingsContext = createContext<UserSettingsContextValue | null>(null);

export function UserSettingsProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const { setAppearance, previewAppearance } = useTheme();
  const activeUserId = useRef(userId);

  useLayoutEffect(() => {
    activeUserId.current = userId;
  }, [userId]);

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshSettings = useCallback(async () => {
    if (!userId) {
      setSettings(null);
      setLoading(false);
      setError(null);
      return null;
    }

    setLoading(true);
    setError(null);
    try {
      const nextSettings = await getMySettings();
      if (activeUserId.current !== userId || nextSettings.user_id !== userId) return null;
      setSettings(nextSettings);
      return nextSettings;
    } catch (settingsError) {
      if (activeUserId.current === userId) setError(getErrorMessage(settingsError, "Could not load settings."));
      throw settingsError;
    } finally {
      if (activeUserId.current === userId) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    setSaving(false);
    void refreshSettings().catch(() => undefined);
  }, [refreshSettings]);

  useEffect(() => {
    if (userId && settings?.user_id === userId) {
      setAppearance(settings.appearance);
    } else if (!authLoading && !userId) {
      setAppearance({ color_theme: "current" });
    }
  }, [authLoading, setAppearance, settings, userId]);

  const saveSettings = useCallback(
    async (update: UserSettingsUpdate) => {
      if (!userId) throw new Error("You must be signed in.");
      const appearanceUpdate = update.appearance;
      const shouldPreview = appearanceUpdate?.theme !== undefined || appearanceUpdate?.color_theme !== undefined;

      setSaving(true);
      setError(null);
      if (shouldPreview && appearanceUpdate) previewAppearance(appearanceUpdate);
      try {
        const savedSettings = await upsertMySettings(update);
        if (activeUserId.current === userId && savedSettings.user_id === userId) {
          setSettings(savedSettings);
          setAppearance(savedSettings.appearance);
        }
        return savedSettings;
      } catch (settingsError) {
        if (activeUserId.current === userId) {
          if (shouldPreview) previewAppearance(null);
          setError(getErrorMessage(settingsError, "Could not save settings."));
        }
        throw settingsError;
      } finally {
        if (activeUserId.current === userId) setSaving(false);
      }
    },
    [previewAppearance, setAppearance, userId],
  );

  const saveSettingsSection = useCallback(
    <Key extends keyof UserSettingsSections>(
      section: Key,
      values: Partial<UserSettingsSections[Key]>,
    ) => saveSettings(buildSectionUpdate(section, values)),
    [saveSettings],
  );

  const markReleaseNoteSeen = useCallback(
    async (version: string) => {
      const savedSettings = await markReleaseNoteAsSeen(version);
      setSettings(savedSettings);
      setError(null);
      return savedSettings;
    },
    [],
  );

  const value = useMemo<UserSettingsContextValue>(
    () => ({
      settings,
      loading,
      saving,
      error,
      refreshSettings,
      saveSettings,
      saveSettingsSection,
      markReleaseNoteSeen,
    }),
    [
      settings,
      loading,
      saving,
      error,
      refreshSettings,
      saveSettings,
      saveSettingsSection,
      markReleaseNoteSeen,
    ],
  );

  return (
    <UserSettingsContext.Provider value={value}>
      {children}
    </UserSettingsContext.Provider>
  );
}

export function useUserSettings(): UserSettingsContextValue {
  const context = useContext(UserSettingsContext);
  if (!context) {
    throw new Error("useUserSettings must be used within <UserSettingsProvider>");
  }
  return context;
}
