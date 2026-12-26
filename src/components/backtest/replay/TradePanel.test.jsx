// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { startDraft } from '../../../utils/replayDraft';
import TradePanel from './TradePanel';

let root;
const find = (id) => document.querySelector(`[data-testid="${id}"]`);
const button = (text) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent).trim() === text);
const list = { all: ['Break'], add() {}, remove() {} };
const order = { targets: [{ r: 3, percent: 100 }], toEntry: true };

function render(props) {
  const on = { onStart: vi.fn(), onPlace: vi.fn(), onCancelDraft: vi.fn(), setDraft: vi.fn(), onOrderPrefs: vi.fn(), onAsk: vi.fn(), actions: { change: vi.fn(), close: vi.fn(), cancelOrder: vi.fn() } };
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(
    <TradePanel view={{ price: 100, clock: 0, decimals: 1, ticket: null, position: null }} draft={null} tags={{ strategy: '', trigger: '' }} onTags={() => {}} lists={{ strategies: list, triggers: list }} runTrades={[]} {...on} {...props} />,
  ));
  return on;
}

describe('the trade panel', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  it('counts the win rate like the rest of the page: a breakeven is neither', () => {
    render({ runTrades: [{ result: 'win', rResult: 2 }, { result: 'loss', rResult: -1 }, { result: 'breakeven', rResult: 0 }] });
    expect(find('replay-run-stats').textContent).toBe('עסקאות בסימולציה3הצלחה50%סך הכל+1R');
  });

  it('does not open a trade that would be missing from the statistics', () => {
    const draft = startDraft({ direction: 'long', price: 100, decimals: 1, order, candles: [] });
    const on = render({ draft });
    expect(button('פתח לונג').disabled).toBe(true);
    expect(find('replay-draft').textContent).toContain('בחר למטה אסטרטגיה או טריגר');
    act(() => root.unmount());
    render({ draft, tags: { strategy: 'Break', trigger: '' }, onPlace: on.onPlace });
    act(() => button('פתח לונג').click());
    expect(on.onPlace).toHaveBeenCalledWith(expect.objectContaining({ direction: 'long', entry: 100, stop: draft.stop }));
  });

  it('closes part of an open trade, or moves its stop to the entry', () => {
    const position = {
      id: 'p', direction: 'long', entry: 100, stop: 95, initialStop: 95, risk: 5, left: 1, entryAt: 0, high: 104, low: 98,
      targets: [{ price: 115, fraction: 1, toEntry: true }], exits: [],
    };
    const { actions } = render({ view: { price: 103, clock: 3600000, decimals: 1, ticket: null, position } });
    expect(find('replay-open-trade').textContent).toContain('+0.6R');
    act(() => button('סגור 50 אחוז ממה שפתוח').click());
    expect(actions.close).toHaveBeenCalledWith(0.5);
    act(() => button('SL→BE').click());
    expect(actions.change).toHaveBeenCalledWith({ stop: 100 });
  });
});
