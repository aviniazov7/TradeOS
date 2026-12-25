import { useEffect } from 'react';
import { useStableCallbacks } from './useStableCallbacks';

const NAMES = { ' ': 'toggle', ArrowRight: 'forward', ArrowLeft: 'back', Delete: 'erase', Backspace: 'erase', Escape: 'escape' };

/**
 * The replay's keyboard: space plays, the arrows step, Delete removes the
 * selected drawing. Silent while the user types, or while a dialog or a menu
 * is open, which have keys of their own.
 * @param actions { toggle, forward, back, erase, escape }
 */
export function useReplayKeys(actions) {
  const on = useStableCallbacks(actions);
  useEffect(() => {
    const onKey = (e) => {
      const name = NAMES[e.key];
      if (!name || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === ' ' && e.target.closest?.('[role="switch"]')) return; // it turns the switch
      if (document.querySelector('[data-popover], [role="dialog"], .react-datepicker')) return;
      // Space on a focused button would also press it.
      e.preventDefault();
      on[name]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [on]);
}
