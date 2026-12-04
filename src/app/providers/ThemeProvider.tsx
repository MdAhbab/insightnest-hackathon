import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Theme = "light" | "dark";
export type ThemeMode = "light" | "dark" | "system";

interface ThemeContextValue {
  theme: Theme;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  toggle: () => void;
}

const ThemeCtx = createContext<ThemeContextValue>({
  theme: "light",
  themeMode: "system",
  setThemeMode: () => {},
  toggle: () => {},
});

const STORAGE_KEY = "insightnest.theme";

function resolveSystemTheme(): Theme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function initialThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
  } catch {}
  return "system";
}

function resolveTheme(mode: ThemeMode): Theme {
  if (mode === "light" || mode === "dark") return mode;
  return resolveSystemTheme();
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(initialThemeMode);
  const [theme, setTheme] = useState<Theme>(() => {
    const preset =
      typeof document !== "undefined" ? document.documentElement.getAttribute("data-theme") : null;
    const mode = initialThemeMode();
    if (mode === "light" || mode === "dark") return mode;
    if (preset === "light" || preset === "dark") return preset;
    return resolveSystemTheme();
  });

  useEffect(() => {
    const apply = (resolved: Theme, mode: ThemeMode) => {
      setTheme(resolved);
      document.documentElement.setAttribute("data-theme", resolved);
      document.documentElement.setAttribute("data-theme-mode", mode);
      document.documentElement.style.colorScheme = resolved;
    };

    apply(resolveTheme(themeMode), themeMode);
    try {
      localStorage.setItem(STORAGE_KEY, themeMode);
    } catch {}

    if (themeMode !== "system") return;

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => {
      apply(e.matches ? "dark" : "light", "system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [themeMode]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
  }, []);

  const toggle = useCallback(() => {
    setThemeModeState((prev) => {
      const currentResolved = resolveTheme(prev);
      return currentResolved === "light" ? "dark" : "light";
    });
  }, []);

  return (
    <ThemeCtx.Provider value={{ theme, themeMode, setThemeMode, toggle }}>
      {children}
    </ThemeCtx.Provider>
  );
}

export const useTheme = () => useContext(ThemeCtx);
