// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import toast from 'react-hot-toast';
import { buildIbkrImportTrades, parseIbkrFlex } from '../../utils/ibkrFlex';

const svc = vi.hoisted(() => ({
  connectIbkrFlex: vi.fn(),
  disconnectIbkrFlex: vi.fn(),
  getIbkrFlexStatus: vi.fn(),
  syncIbkrFlexStatement: vi.fn(),
}));
vi.mock('../../services/firebase', () => ({ auth: { currentUser: null } }));
vi.mock('../../services/ibkrService', async () => ({
  ...(await vi.importActual('../../services/ibkrService')),
  ...svc,
}));
vi.mock('react-hot-toast', () => {
  const t = vi.fn();
  t.success = vi.fn();
  t.error = vi.fn();
  return { default: t };
});
vi.mock('../shared/ConfirmDialog', () => ({
  default: ({ isOpen, onConfirm, confirmText }) => (isOpen ? <button type="button" data-testid="confirm" onClick={onConfirm}>{confirmText}</button> : null),
}));

import IbkrFlexCard from './IbkrFlexCard';

// Synthetic values and a synthetic Flex report: a stock and a futures round
// trip, plus a position still open.
const TOKEN = '111122223333444455556666';
const t = (a) => `<Trade accountId="U0000001" currency="USD" levelOfDetail="EXECUTION" ${a} />`;
const FLEX = `<?xml version="1.0" encoding="UTF-8"?>
<FlexQueryResponse queryName="TradeOS" type="AF"><FlexStatements count="1"><FlexStatement accountId="U0000001"><Trades>
${t('assetCategory="STK" symbol="AAPL" conid="1" multiplier="1" tradeID="1" dateTime="20261201;100000" quantity="10" tradePrice="200" ibCommission="-1" openCloseIndicator="O"')}
${t('assetCategory="STK" symbol="AAPL" conid="1" multiplier="1" tradeID="2" dateTime="20261202;100000" quantity="-10" tradePrice="210" ibCommission="-1" openCloseIndicator="C"')}
${t('assetCategory="FUT" symbol="MESH7" underlyingSymbol="MES" conid="2" multiplier="5" tradeID="3" dateTime="20261203;093000" quantity="1" tradePrice="6000" ibCommission="-0.6" openCloseIndicator="O"')}
${t('assetCategory="FUT" symbol="MESH7" underlyingSymbol="MES" conid="2" multiplier="5" tradeID="4" dateTime="20261203;100000" quantity="-1" tradePrice="6004" ibCommission="-0.6" openCloseIndicator="C"')}
${t('assetCategory="STK" symbol="MSFT" conid="4" multiplier="1" tradeID="6" dateTime="20261204;100000" quantity="5" tradePrice="400" ibCommission="-1" openCloseIndicator="O"')}
</Trades></FlexStatement></FlexStatements></FlexQueryResponse>`;
const EMPTY = '<FlexQueryResponse queryName="TradeOS" type="AF"><FlexStatements count="1"><FlexStatement accountId="U0000001"><Trades /></FlexStatement></FlexStatements></FlexQueryResponse>';

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

let root;
let el;
let onImportBulk;

beforeEach(() => {
  svc.getIbkrFlexStatus.mockResolvedValue({ connected: false, queryId: null });
  svc.connectIbkrFlex.mockResolvedValue({ ok: true, queryId: '987654' });
  svc.syncIbkrFlexStatement.mockResolvedValue(FLEX);
  svc.disconnectIbkrFlex.mockResolvedValue({ ok: true });
  onImportBulk = vi.fn(async (rows) => rows.length);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
  vi.clearAllMocks();
  localStorage.clear();
});

async function render(props = {}) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(<IbkrFlexCard uid="uid1" journalId="j1" existingTrades={[]} onImportBulk={onImportBulk} {...props} />);
  });
}

const button = (label) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const connectTile = () => el.querySelector('[data-testid="ibkr-connect"]');
const click = async (node) => { await act(async () => { node.click(); }); };
async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function openFormAndFill(token = TOKEN, query = '987654') {
  await click(connectTile());
  await type(el.querySelector('input[name="ibkr-token"]'), token);
  await type(el.querySelector('input[name="ibkr-query"]'), query);
}

describe('IbkrFlexCard', () => {
  it('offers to connect, with the Flex steps and a read-only note', async () => {
    await render();
    expect(el.textContent).toContain('Interactive Brokers');
    const tile = connectTile();
    expect(tile.tagName).toBe('BUTTON');
    expect(tile.textContent).toContain('חבר');
    expect(tile.querySelector('img[alt="interactivebrokers"]')).toBeTruthy();
    expect(el.textContent).not.toContain('IB' + 'Interactive');
    await click(connectTile());
    const form = el.querySelector('[data-testid="ibkr-form"]');
    expect(form.textContent).toContain('Flex Queries');
    expect(form.textContent).toContain('Flex Web Service');
    expect(form.textContent).toContain('אי אפשר לסחור');
    expect(el.querySelector('input[name="ibkr-token"]').type).toBe('password');
  });

  it('keeps "connect" off until the token and query id look right', async () => {
    await render();
    await openFormAndFill('bad token', '98a');
    const submit = el.querySelector('[data-testid="ibkr-form"] button[type="submit"]');
    expect(submit.disabled).toBe(true);
    expect(el.textContent).toContain('בלי רווחים');
    expect(el.textContent).toContain('Query ID הוא מספר');
    await type(el.querySelector('input[name="ibkr-token"]'), TOKEN);
    await type(el.querySelector('input[name="ibkr-query"]'), '987654');
    expect(submit.disabled).toBe(false);
  });

  it('connects, drops the token, and imports the closed round trips at once', async () => {
    await render();
    await openFormAndFill(` ${TOKEN} `, ' 987654 ');
    await click(el.querySelector('[data-testid="ibkr-form"] button[type="submit"]'));
    expect(svc.connectIbkrFlex).toHaveBeenCalledWith({ token: TOKEN, queryId: '987654' });
    expect(el.querySelector('input[name="ibkr-token"]')).toBeNull();
    expect(el.textContent).toContain('987654');
    expect(svc.syncIbkrFlexStatement).toHaveBeenCalledTimes(1);
    const rows = onImportBulk.mock.calls[0][0];
    expect(rows.map((r) => r.pair).sort()).toEqual(['AAPL', 'MES']);
    expect(rows.every((r) => r.source === 'ibkr_import')).toBe(true);
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('2 עסקאות יובאו מ-IBKR'), expect.anything());
    // The skipped open MSFT position is named in the same toast.
    expect(toast.success.mock.calls.at(-1)[0]).toContain('דולגו');
    expect(JSON.stringify(localStorage)).not.toContain(TOKEN);
  });

  it('keeps the form when IBKR rejects the token', async () => {
    svc.connectIbkrFlex.mockRejectedValueOnce(Object.assign(new Error('ה-Token לא תקין.'), { code: 'token_invalid' }));
    await render();
    await openFormAndFill();
    await click(el.querySelector('[data-testid="ibkr-form"] button[type="submit"]'));
    expect(toast.error).toHaveBeenCalledWith('ה-Token לא תקין.');
    expect(el.querySelector('[data-testid="ibkr-form"]')).toBeTruthy();
    expect(svc.syncIbkrFlexStatement).not.toHaveBeenCalled();
  });

  it('skips trades already in the journal on the next sync', async () => {
    svc.getIbkrFlexStatus.mockResolvedValue({ connected: true, queryId: '987654' });
    const already = buildIbkrImportTrades(parseIbkrFlex(FLEX).executions).trades.find((r) => r.pair === 'AAPL');
    await render({ existingTrades: [already] });
    await click(button('סנכרן'));
    expect(onImportBulk.mock.calls[0][0].map((r) => r.pair)).toEqual(['MES']);
  });

  it('says so when there is nothing new, and when the report has no executions', async () => {
    svc.getIbkrFlexStatus.mockResolvedValue({ connected: true, queryId: '987654' });
    const all = buildIbkrImportTrades(parseIbkrFlex(FLEX).executions).trades;
    await render({ existingTrades: all });
    await click(button('סנכרן'));
    expect(onImportBulk).not.toHaveBeenCalled();
    expect(toast.mock.calls.at(-1)[0]).toContain('אין עסקאות חדשות');

    svc.syncIbkrFlexStatement.mockResolvedValueOnce(EMPTY);
    await click(button('סנכרן'));
    expect(toast.mock.calls.at(-1)[0]).toContain('Executions');
  });

  it('shows the last sync time after a sync', async () => {
    svc.getIbkrFlexStatus.mockResolvedValue({ connected: true, queryId: '987654' });
    await render();
    expect(el.textContent).toContain('עוד לא סונכרן');
    await click(button('סנכרן'));
    expect(el.textContent).toMatch(/סונכרן לאחרונה: \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
    expect(Number(localStorage.getItem('tradeos_ibkr_sync_uid1'))).toBeGreaterThan(0);
  });

  it('flags a token that needs replacing, and offers to reconnect', async () => {
    svc.getIbkrFlexStatus.mockResolvedValue({ connected: true, queryId: '987654' });
    svc.syncIbkrFlexStatement.mockRejectedValueOnce(Object.assign(new Error('תוקף ה-Token פג.'), { code: 'token_expired' }));
    await render();
    await click(button('סנכרן'));
    expect(toast.error).toHaveBeenCalledWith('תוקף ה-Token פג.');
    expect(el.querySelector('[data-testid="ibkr-problem"]').textContent).toContain('תוקף ה-Token פג');
    await click(button('חבר מחדש'));
    expect(el.querySelector('input[name="ibkr-query"]').value).toBe('987654');
    expect(el.querySelector('input[name="ibkr-token"]').value).toBe('');
  });

  it('goes back to "connect" when the server has no connection', async () => {
    svc.getIbkrFlexStatus.mockResolvedValue({ connected: true, queryId: '987654' });
    svc.syncIbkrFlexStatement.mockRejectedValueOnce(Object.assign(new Error('לא מחובר'), { code: 'not_connected' }));
    await render();
    await click(button('סנכרן'));
    expect(button('סנכרן')).toBeUndefined();
    expect(connectTile()).toBeTruthy();
  });

  it('asks for a journal before syncing', async () => {
    svc.getIbkrFlexStatus.mockResolvedValue({ connected: true, queryId: '987654' });
    await render({ journalId: null });
    await click(button('סנכרן'));
    expect(toast.error).toHaveBeenCalledWith('בחר יומן לפני הסנכרון');
    expect(svc.syncIbkrFlexStatement).not.toHaveBeenCalled();
  });

  it('disconnects after a confirmation', async () => {
    svc.getIbkrFlexStatus.mockResolvedValue({ connected: true, queryId: '987654' });
    await render();
    await click(button('נתק'));
    await click(el.querySelector('[data-testid="confirm"]'));
    expect(svc.disconnectIbkrFlex).toHaveBeenCalledTimes(1);
    expect(connectTile()).toBeTruthy();
  });
});
