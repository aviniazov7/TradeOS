// @vitest-environment happy-dom
// The saved days of the morning and evening journals, in plain words.
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import JournalHistory from './JournalHistory';

let root;
let host;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); });
const show = (props) => act(async () => { root.render(<JournalHistory type="morning" {...props} />); });

describe('JournalHistory', () => {
  it('says that nothing was written yet', async () => {
    await show({ entries: [] });
    expect(host.textContent).toContain('עוד לא כתבת ביומן');
    expect(host.textContent).toContain('כל יום שתשמור יופיע כאן');
  });

  it('asks before it deletes a day, and deletes that day', async () => {
    const onDeleteEntry = vi.fn(async () => {});
    await show({ entries: [{ id: 'day-1', date: '2026-12-20', emotion: 'calm', readinessLevel: 7 }], onDeleteEntry });
    await act(async () => { [...host.querySelectorAll('button')].at(-1).click(); });
    expect(document.body.textContent).toContain('מחיקה מהיומן');
    expect(document.body.textContent).toContain('למחוק את מה שכתבת ביום הזה?');
    expect(onDeleteEntry).not.toHaveBeenCalled();
    await act(async () => { [...document.querySelectorAll('button')].find((button) => button.textContent === 'מחק').click(); });
    expect(onDeleteEntry).toHaveBeenCalledWith('day-1');
  });
});
