import { createContext, useContext } from 'react';

// The user's journals and the active one. The provider lives in JournalProvider.jsx.
// Kept apart from the provider component, so neither module mixes
// components with other exports (React fast refresh).
export const JournalContext = createContext(null);

export function useJournalContext() {
  const ctx = useContext(JournalContext);
  if (!ctx) throw new Error('useJournalContext must be inside JournalProvider');
  return ctx;
}
