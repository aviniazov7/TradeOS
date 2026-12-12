import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useKeyedState } from './useKeyedState';

const storedTheme = (uid) => (uid ? localStorage.getItem(`tradeos_theme_${uid}`) || 'dark' : 'dark');

export function useTheme() {
  const { user } = useAuth();
  const uid = user?.uid;

  // Each account has its own saved theme. On login, logout or an account
  // switch the theme is read for the new user in the same render, so the
  // save below never writes the previous user's theme under the new id.
  const [theme, setTheme] = useKeyedState(uid, storedTheme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
    } else {
      root.classList.remove('light');
    }
    if (uid) {
      localStorage.setItem(`tradeos_theme_${uid}`, theme);
    }
  }, [theme, uid]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  return { theme, toggleTheme, isDark: theme === 'dark' };
}
