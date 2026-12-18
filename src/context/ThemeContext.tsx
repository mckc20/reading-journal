import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { isDarkOnlyColorTheme, parseColorTheme, type ColorTheme } from "@/lib/colorThemes";
import type { SettingsTheme } from "@/types";

export type Theme = SettingsTheme;
type ThemePreferences = { theme: Theme; color_theme: ColorTheme };
type ResolvedTheme = "light" | "dark";

const THEME_STORAGE_KEY = "reading-journal-theme";
const COLOR_THEME_STORAGE_KEY = "reading-journal-color-theme";
const SYSTEM_THEME_QUERY = "(prefers-color-scheme: dark)";

interface ThemeContextValue {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setAppearance: (preferences: Partial<ThemePreferences>) => void;
  previewAppearance: (preferences: Partial<ThemePreferences> | null) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isTheme(value: string | null): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia(SYSTEM_THEME_QUERY).matches ? "dark" : "light";
}

function getStoredTheme(): Theme {
  if (typeof window === "undefined") return "system";
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

function applyThemeToDocument(theme: ResolvedTheme, colorTheme: ColorTheme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  root.dataset.colorTheme = colorTheme;
  root.dataset.colorMode = theme;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [{ theme, color_theme: colorTheme }, setPreferences] = useState<ThemePreferences>(() => ({
    theme: getStoredTheme(),
    color_theme: parseColorTheme(document.documentElement.dataset.colorTheme),
  }));
  const [preview, previewAppearance] = useState<Partial<ThemePreferences> | null>(null);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());

  const activeColorTheme = preview?.color_theme ?? colorTheme;
  const mode = preview?.theme ?? theme;
  const preferredTheme = mode === "system" ? systemTheme : mode;
  const resolvedTheme = isDarkOnlyColorTheme(activeColorTheme) ? "dark" : preferredTheme;

  useEffect(() => {
    const mediaQuery = window.matchMedia(SYSTEM_THEME_QUERY);
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? "dark" : "light");
    };

    setSystemTheme(mediaQuery.matches ? "dark" : "light");
    mediaQuery.addEventListener("change", handleChange);

    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, []);

  useLayoutEffect(() => {
    applyThemeToDocument(resolvedTheme, activeColorTheme);
  }, [resolvedTheme, activeColorTheme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, colorTheme);
    } catch {
      return;
    }
  }, [theme, colorTheme]);

  const setAppearance = useCallback((update: Partial<ThemePreferences>) => {
    previewAppearance(null);
    setPreferences((current) => ({
      theme: update.theme ?? current.theme,
      color_theme: update.color_theme ?? current.color_theme,
    }));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      setAppearance,
      previewAppearance,
    }),
    [theme, resolvedTheme, setAppearance]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within <ThemeProvider>");
  }
  return context;
}
