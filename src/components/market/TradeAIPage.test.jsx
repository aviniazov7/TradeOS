// @vitest-environment happy-dom
import { act, useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';

const auth = { user: { uid: 'user-a' } };
const journal = { activeJournalId: 'j1', activeJournal: { name: 'היומן הראשי', initialBalance: 1000 }, loading: false };
const book = { trades: [{ id: 't1', status: 'closed', pnl: 5 }], loading: false };
const dataChatProps = vi.fn();

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../contexts/JournalContext', () => ({ useJournalContext: () => journal }));
vi.mock('../../hooks/useTrades', () => ({ useTrades: vi.fn(() => book) }));
vi.mock('../../hooks/useLinkedExchangeBalance', () => ({ useLinkedExchangeBalance: () => null }));
vi.mock('../../hooks/useDashboardStats', () => ({ useDashboardStats: () => ({}) }));
vi.mock('../shared/AgentAvatar', () => ({ default: () => <span /> }));
vi.mock('./AIChat', () => ({ default: () => <p>the chat</p> }));
vi.mock('./ChartAnalyzer', () => ({ default: () => <p>the charts</p> }));
vi.mock('./AnalystTab', () => ({ default: () => <p>the analyst</p> }));
vi.mock('./DataChat', () => ({
  default: function DataChatStandIn(props) {
    dataChatProps(props);
    const [asked, setAsked] = useState(0);
    return <button type="button" data-testid="data-chat" onClick={() => setAsked(asked + 1)}>asked {asked}</button>;
  },
}));

const { useTrades } = await import('../../hooks/useTrades');
const { useAccessibilityPlace } = await import('../../utils/accessibilityPlace');
const { default: TradeAIPage } = await import('./TradeAIPage');

let root;
let el;
let address;
function Address({ onAddress }) {
  const { pathname, search } = useLocation();
  onAddress(pathname + search);
  return null;
}
const open = async (path = '/trade-ai') => {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await show(path);
};
const show = (path) => act(async () => {
  root.render(
    <MemoryRouter initialEntries={[path || '/trade-ai']}>
      <Address onAddress={(value) => { address = value; }} />
      <LazyMotion features={domAnimation} strict><TradeAIPage /></LazyMotion>
    </MemoryRouter>,
  );
});
const press = (label) => act(async () => { [...el.querySelectorAll('button')].find((node) => node.textContent === label).click(); });
const chat = () => el.querySelector('[data-testid="data-chat"]');
const hidden = () => !!chat().closest('[hidden]');

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
  window.HTMLElement.prototype.animate = () => ({
    cancel() {}, finish() {}, play() {}, pause() {}, addEventListener() {}, removeEventListener() {},
    finished: Promise.resolve(), ready: Promise.resolve(), currentTime: 0, playState: 'finished',
  });
});
beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { uid: 'user-a' };
  Object.assign(journal, { activeJournalId: 'j1', loading: false });
  book.loading = false;
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

describe('TradeAI', () => {
  it('opens on the chat, as before, and does not load the data chat', async () => {
    await open();
    expect(el.textContent).toContain('the chat');
    expect(chat()).toBeNull();
    for (const label of ['צ׳אט', 'הנתונים שלי', 'ניתוח גרפים', 'האנליסט שלך']) expect(el.textContent).toContain(label);
  });

  it('leaves a phone to the tool: no line of numbers, and a place for the accessibility button', async () => {
    await open();
    const line = [...el.querySelectorAll('span')].find((node) => node.textContent.startsWith('הסוכן רואה את'));
    expect(line.className).toContain('hidden');
    expect(line.className).toContain('lg:inline');
    let place = null;
    const Reader = () => { const at = useAccessibilityPlace(); return <i ref={() => { place = at; }} />; };
    const other = createRoot(document.createElement('div'));
    await act(async () => { other.render(<Reader />); });
    expect(el.contains(place)).toBe(true);
    expect(place.className).toContain('md:hidden');
    await act(async () => { other.unmount(); });
  });

  it('keeps the tab in the address', async () => {
    await open();
    await press('הנתונים שלי');
    expect(address).toBe('/trade-ai?tab=data');
    expect(hidden()).toBe(false);
    await press('ניתוח גרפים');
    expect(address).toBe('/trade-ai?tab=analyze');
    expect(el.textContent).toContain('the charts');
    await press('צ׳אט');
    expect(address).toBe('/trade-ai');
  });

  it('opens the data chat from its address, and the chat from one that does not exist', async () => {
    await open('/trade-ai?tab=data');
    expect(hidden()).toBe(false);
    expect(el.textContent).not.toContain('the chat');
    await act(async () => { root.unmount(); });
    el.remove();
    await open('/trade-ai?tab=nothing');
    expect(el.textContent).toContain('the chat');
  });

  it('gives the data chat the trades of the open journal only', async () => {
    await open('/trade-ai?tab=data');
    expect(useTrades).toHaveBeenCalledWith('j1');
    expect(dataChatProps).toHaveBeenLastCalledWith(expect.objectContaining({
      trades: book.trades, journalId: 'j1', journalName: 'היומן הראשי', loading: false, active: true,
    }));
  });

  it('does not let a question start before the journal and its trades are loaded', async () => {
    book.loading = true;
    await open('/trade-ai?tab=data');
    expect(dataChatProps).toHaveBeenLastCalledWith(expect.objectContaining({ loading: true }));
    book.loading = false;
    journal.loading = true;
    await show();
    expect(dataChatProps).toHaveBeenLastCalledWith(expect.objectContaining({ loading: true }));
  });

  it('keeps the answers of the data chat while another tab is open', async () => {
    await open('/trade-ai?tab=data');
    await press('asked 0');
    await press('האנליסט שלך');
    expect(hidden()).toBe(true);
    expect(dataChatProps).toHaveBeenLastCalledWith(expect.objectContaining({ active: false }));
    await press('הנתונים שלי');
    expect(hidden()).toBe(false);
    expect(chat().textContent).toBe('asked 1');
  });

  it('starts a new data chat for another user', async () => {
    await open('/trade-ai?tab=data');
    await press('asked 0');
    expect(chat().textContent).toBe('asked 1');
    auth.user = { uid: 'user-b' };
    await show();
    expect(chat().textContent).toBe('asked 0');
  });
});
