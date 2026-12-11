// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import TradeAgentCard from './TradeAgentCard';

let root;
let el;
async function render(trades) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(<MemoryRouter><TradeAgentCard trades={trades} /></MemoryRouter>);
  });
}

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

const titleRow = () => el.querySelector('.agent__title-row');

// Synthetic closed trades only.
const day = 86400000;
const trades = [
  { id: 'a', status: 'closed', pair: 'AAAUSDT', direction: 'long', pnl: 40, date: new Date(Date.now() - 2 * day).toISOString() },
  { id: 'b', status: 'closed', pair: 'BBBUSDT', direction: 'short', pnl: -25, date: new Date(Date.now() - day).toISOString() },
];

describe('home agent card title', () => {
  it('shows the TradeAI avatar next to the title instead of an "AI" chip', async () => {
    await render(trades);
    expect(titleRow().textContent).toContain('הסוכן שלך');
    expect(titleRow().querySelector('[data-testid="coach-avatar"]')).toBeTruthy();
    expect(titleRow().querySelector('.chip')).toBeNull();
    expect(titleRow().textContent).not.toContain('AI');
  });

  it('shows the avatar in the empty state too', async () => {
    await render([]);
    expect(el.textContent).toContain('ממתין לעסקאות סגורות');
    expect(titleRow().querySelector('[data-testid="coach-avatar"]')).toBeTruthy();
    expect(titleRow().querySelector('.chip')).toBeNull();
  });
});
