import { createContext, useContext } from 'react';

// The signed-in user and auth actions. The provider lives in AuthProvider.jsx.
// Kept apart from the provider component, so neither module mixes
// components with other exports (React fast refresh).
export const AuthContext = createContext(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
