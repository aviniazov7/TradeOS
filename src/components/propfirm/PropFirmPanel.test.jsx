// @vitest-environment happy-dom
// The consistency rule of a challenge, before there is a profit to measure.
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import PropFirmPanel from './PropFirmPanel';

let root;
let host;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); });

describe('PropFirmPanel', () => {
  it('writes the limit of the consistency rule in words, not with a sign that turns around in Hebrew', async () => {
    const propFirm = { enabled: true, accountSize: 100000, profitTargetPct: 10, maxDailyLossPct: 5, maxDrawdownPct: 10, minTradingDays: 4, consistencyPct: 40 };
    await act(async () => { root.render(<PropFirmPanel propFirm={propFirm} trades={[]} onEdit={() => {}} />); });
    expect(host.textContent).toContain('עקביות עד 40% · אין רווח עדיין');
    expect(host.textContent).not.toMatch(/[≤≥]/);
  });
});
