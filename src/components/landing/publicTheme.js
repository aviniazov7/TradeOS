import { useCallback, useState } from 'react';

// Day/night choice of the public pages. Dark unless the visitor picked day
// mode on this device; the app keeps its own per-user theme after login.
export const PUBLIC_THEME_KEY = 'tradeos_theme_public';

function readPublicTheme() {
  try {
    return localStorage.getItem(PUBLIC_THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function usePublicTheme() {
  const [theme, setTheme] = useState(readPublicTheme);
  const toggle = useCallback(() => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    try {
      localStorage.setItem(PUBLIC_THEME_KEY, next);
    } catch {
      // Storage blocked (private mode): the choice lasts for this visit.
    }
  }, [theme]);
  return [theme, toggle];
}

// Every landing screenshot has a day-mode twin: NAME.webp -> NAME-light.webp.
export function themedShot(src, theme) {
  return theme === 'light' ? src.replace(/\.webp$/, '-light.webp') : src;
}
