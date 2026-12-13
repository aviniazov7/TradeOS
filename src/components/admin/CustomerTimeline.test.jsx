// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';

const net = vi.hoisted(() => ({ calls: [] }));
const pending = () => {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  net.calls.push(resolve);
  return promise;
};

vi.mock('../../services/firestoreService', () => ({ getAllPayments: () => Promise.resolve([]) }));
vi.mock('../../services/pushService', () => ({ adminListAuditEvents: () => pending() }));

const { CustomerTimeline } = await import('./AdminPanel');

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root = null;
let host = null;
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
  net.calls = [];
});

async function render(user) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => { root.render(<CustomerTimeline user={user} />); });
}

const DAY = 86400000;
const customer = (id) => ({ id, createdAt: new Date(Date.now() - 3 * DAY).toISOString() });

describe('CustomerTimeline', () => {
  it('loads, then lists the customer events', async () => {
    await render(customer('a'));
    expect(host.textContent).toContain('טוען…');
    await act(async () => { net.calls[0]([]); });
    expect(host.textContent).toContain('נרשם ל-TradeOS');
  });

  it('shows "loading" for the next customer instead of the previous timeline', async () => {
    await render(customer('a'));
    await act(async () => { net.calls[0]([]); });
    expect(host.textContent).toContain('נרשם ל-TradeOS');
    await render(customer('b'));
    expect(host.textContent).toContain('טוען…');
    expect(host.textContent).not.toContain('נרשם ל-TradeOS');
  });

  it('shows "loading" and fetches nothing without a customer', async () => {
    await render(null);
    expect(host.textContent).toContain('טוען…');
    expect(net.calls).toHaveLength(0);
  });
});
