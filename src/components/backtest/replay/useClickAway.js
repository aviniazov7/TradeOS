import { useEffect } from 'react';
import { useCloseOnEscape } from '../../../hooks/useCloseOnEscape';

/** Close a small menu by a press anywhere else, or by Escape. */
export function useClickAway(menu, open, close) {
  useCloseOnEscape(open, close);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!menu.current?.contains(e.target)) close(); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  });
}
