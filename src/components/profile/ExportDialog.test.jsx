// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, domAnimation } from 'framer-motion';

const service = vi.hoisted(() => ({ load: null, save: null }));
vi.mock('../../services/exportService', async (original) => ({
  ...await original(),
  loadExportData: (...args) => service.load(...args),
  exportToExcel: (...args) => service.save(...args),
}));
vi.mock('../../services/firestoreService', () => ({ getUserCollectionDocs: async () => [], getUserProfile: async () => null }));
vi.mock('../../services/fxService', () => ({ getUsdRates: () => [], loadUsdRates: async () => {} }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import toast from 'react-hot-toast';
import ExportDialog from './ExportDialog';

const USER = { uid: 'u1' };
const trade = (journalId, year) => ({ journalId, entryDate: `${year}-06-01T10:00:00.000Z` });
const DATA = {
  journals: [{ id: 'a', name: 'Main' }, { id: 'b', name: 'Gold' }],
  trades: [trade('a', 2026), trade('a', 2026), trade('a', 2025), trade('b', 2026)],
  backtestJournals: [{ id: 't', name: 'Tests' }], backtests: [{ backtestJournalId: 't', date: '2026-01-02' }], dca: [], notebookEntries: [{ date: '2025-04-04' }],
};

let view;
const onClose = vi.fn();
async function open() {
  const el = document.body.appendChild(document.createElement('div'));
  const root = createRoot(el);
  await act(async () => { root.render(<LazyMotion features={domAnimation}><ExportDialog user={USER} onClose={onClose} /></LazyMotion>); });
  view = async () => { await act(async () => { root.unmount(); }); el.remove(); };
}
const dialog = () => document.querySelector('[role="dialog"]');
const lines = () => Object.fromEntries([...dialog().querySelectorAll('[role="checkbox"]')].map((line) => [line.children[1].textContent, `${line.getAttribute('aria-checked') === 'true' ? 'on' : 'off'}${line.children[2] ? ` ${line.children[2].textContent}` : ''}`]));
const button = (text) => [...dialog().querySelectorAll('button')].find((b) => b.textContent.trim() === text || (b.getAttribute('role') === 'checkbox' && b.children[1].textContent === text));
const press = (text) => act(async () => { button(text).click(); });
const main = () => [...dialog().querySelectorAll('button')].find((b) => /שורות|בחר מה|טוען/.test(b.textContent));

describe('choosing what to export', () => {
  beforeAll(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    // The window opens with an animation, and one that is cut short is an error here.
    const finished = Promise.resolve();
    window.HTMLElement.prototype.animate = () => ({
      cancel() {}, finish() {}, play() {}, pause() {}, addEventListener() {}, removeEventListener() {},
      finished, ready: finished, currentTime: 0, playState: 'finished',
    });
  });
  beforeEach(() => {
    vi.clearAllMocks();
    service.load = vi.fn(async () => ({ data: DATA, failed: [] }));
    service.save = vi.fn(async () => ({ filename: 'file.xlsx', total: 1 }));
  });
  afterEach(async () => { await view?.(); view = null; });

  it('opens with everything picked, and shows only what the user has', async () => {
    await open();
    expect(lines()).toEqual({ 'הכל': 'on', 'עסקאות': 'on 4', 'יומנים': 'on 2', 'בקטסטים': 'on 1', 'מחברת': 'on 1', 'פרטי החשבון': 'on' });
    expect(main().textContent).toBe('ייצוא 8 שורות');
    await act(async () => { main().click(); });
    expect(service.save).toHaveBeenCalledWith(USER, { data: DATA, kinds: ['trades', 'journals', 'backtests', 'notebookEntries', 'account'], journals: {}, year: undefined });
    expect(toast.success).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('exports one journal of one year, and nothing else', async () => {
    await open();
    await press('הכל');
    expect(main().disabled).toBe(true);
    expect(main().textContent).toBe('בחר מה לייצא');
    await press('עסקאות');
    await press('Main');
    expect(lines()['עסקאות']).toBe('on 3');
    await press('2026');
    expect(lines()['עסקאות']).toBe('on 2');
    expect(lines()['הכל']).toBe('off');
    expect(main().textContent).toBe('ייצוא 2 שורות');
    await act(async () => { main().click(); });
    expect(service.save.mock.calls[0][1]).toMatchObject({ kinds: ['trades'], journals: { trades: ['a'] }, year: 2026 });
    // The data was read once, and not again for the file.
    expect(service.load).toHaveBeenCalledTimes(1);
  });

  it('turns a kind on when one of its journals is picked', async () => {
    await open();
    await press('הכל');
    expect(dialog().querySelectorAll('[role="group"][aria-label="יומנים של עסקאות"] [aria-pressed="true"]')).toHaveLength(0);
    await press('Gold');
    expect(lines()).toMatchObject({ 'עסקאות': 'on 1', 'יומנים': 'off 2', 'בקטסטים': 'off 1' });
    // The tick turns it off and on again with the same journal.
    await press('עסקאות');
    await press('עסקאות');
    expect(button('Gold').getAttribute('aria-pressed')).toBe('true');
    await press('עסקאות');
    await press('כל היומנים');
    expect(lines()['עסקאות']).toBe('on 4');
    expect(main().textContent).toBe('ייצוא 4 שורות');
  });

  it('goes back to all the journals when every one of them is picked, and to everything with one press', async () => {
    await open();
    await press('Main');
    await press('Gold');
    expect(button('כל היומנים').getAttribute('aria-pressed')).toBe('true');
    await press('2025');
    await press('בקטסטים');
    expect(lines()).toMatchObject({ 'הכל': 'off', 'עסקאות': 'on 1', 'בקטסטים': 'off 0', 'מחברת': 'on 1' });
    await press('הכל');
    expect(lines()).toMatchObject({ 'הכל': 'on', 'עסקאות': 'on 4', 'בקטסטים': 'on 1' });
  });

  it('does not ask what has only one answer', async () => {
    service.load = async () => ({ data: { journals: [{ id: 'a', name: 'Main' }], trades: [trade('a', 2026)] }, failed: [] });
    await open();
    expect(dialog().querySelectorAll('[role="group"]')).toHaveLength(0);
  });

  it('does not make a file of the account alone', async () => {
    service.load = async () => ({ data: {}, failed: [] });
    await open();
    expect(lines()).toEqual({ 'הכל': 'on', 'פרטי החשבון': 'on' });
    expect(main().disabled).toBe(true);
  });

  it('says what did not load, and tries again', async () => {
    service.load = vi.fn(async () => ({ data: { ...DATA, backtests: undefined }, failed: ['backtests'] }));
    await open();
    expect(dialog().querySelector('[role="alert"]').textContent).toContain('לא נטענו: בקטסטים.');
    service.load = vi.fn(async () => ({ data: DATA, failed: [] }));
    await press('נסה שוב');
    expect(dialog().querySelector('[role="alert"]')).toBeNull();
    expect(lines()['בקטסטים']).toBe('on 1');
  });

  it('stays open when the file could not be made', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    service.save = async () => { throw new Error('no room'); };
    await open();
    await act(async () => { main().click(); });
    expect(toast.error).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(main().disabled).toBe(false);
    vi.restoreAllMocks();
  });
});
