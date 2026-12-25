import { describe, expect, it } from 'vitest';
import { backtestSettingsSnapshot, backtestTradeSnapshot, defaultBacktestPair, defaultBacktestTimeframe } from './backtestForm';

describe('defaultBacktestTimeframe', () => {
  it('is the last one that was saved, whatever the date on the chart', () => {
    const trades = [
      { id: 'a', timeframe: '1H', date: '2026-08-01', createdAt: new Date('2026-12-01') },
      { id: 'b', timeframe: '15m', date: '2024-01-01', createdAt: { toDate: () => new Date('2026-12-20') } },
      // Saved a moment ago: the server did not write its time yet.
      { id: 'c', timeframe: '5m', date: '2026-01-01', createdAt: null },
    ];
    expect(defaultBacktestTimeframe({ trades })).toBe('15m');
    expect(defaultBacktestTimeframe({ trades, lastUsed: '5m' })).toBe('5m');
    expect(defaultBacktestTimeframe({ trades: [{ createdAt: new Date() }, trades[0]] })).toBe('1H');
    expect(defaultBacktestTimeframe({ trades: [] })).toBe('4H');
    expect(defaultBacktestTimeframe()).toBe('4H');
  });
});

describe('defaultBacktestPair', () => {
  it('uses the journal\'s first selected symbol', () => {
    expect(defaultBacktestPair({
      pairs: ['eur/usd', 'GBPUSD'],
      trades: [{ pair: 'NAS100', date: '2026-10-01' }],
      lastUsed: 'USDJPY',
    })).toBe('EURUSD');
  });

  it('skips a blank pair and keeps the next selected symbol', () => {
    expect(defaultBacktestPair({ pairs: ['', '  ', 'US30'] })).toBe('US30');
  });

  it('uses the last symbol saved in that journal when none are selected', () => {
    expect(defaultBacktestPair({
      pairs: [],
      lastUsed: 'nas100',
      trades: [{ pair: 'BTCUSDT', date: '2026-10-02' }],
    })).toBe('NAS100');
    expect(defaultBacktestPair({
      pairs: [],
      trades: [
        { pair: 'EURUSD', date: '2026-01-01' },
        { pair: 'GBPUSD', createdAt: '2026-06-01' },
      ],
    })).toBe('GBPUSD');
  });

  it('falls back to BTCUSDT only when the journal has no symbol at all', () => {
    expect(defaultBacktestPair({ pairs: [], trades: [] })).toBe('BTCUSDT');
    expect(defaultBacktestPair({ pairs: ['not a symbol'] })).toBe('BTCUSDT');
  });
});

describe('backtestTradeSnapshot', () => {
  it('counts economic news that were added or taken off as a change, and not how they are kept', () => {
    const cpi = { kind: 'cpi', at: '2026-12-10T13:30:00.000Z', values: [0.3], previous: [] };
    const base = backtestTradeSnapshot({ pair: 'XAUUSD', news: [cpi] });
    expect(backtestTradeSnapshot({ pair: 'XAUUSD', news: [{ ...cpi, values: [0.3, null] }] })).toBe(base);
    expect(backtestTradeSnapshot({ pair: 'XAUUSD', news: [] })).not.toBe(base);
    expect(backtestTradeSnapshot({ pair: 'XAUUSD', news: [{ ...cpi, kind: 'claims' }] })).not.toBe(base);
    expect(backtestTradeSnapshot({ pair: 'XAUUSD' })).toBe(backtestTradeSnapshot({ pair: 'XAUUSD', news: [] }));
  });
});

describe('backtestSettingsSnapshot', () => {
  it('ignores example row keys and treats a typed draft as a change', () => {
    const form = {
      name: 'יומן',
      pairs: ['EURUSD'],
      tradeExamples: [{ title: 'כניסה', chartUrl: '', description: '', _key: 'ex-0' }],
    };
    const base = backtestSettingsSnapshot(form, '');
    expect(backtestSettingsSnapshot({
      ...form,
      tradeExamples: [{ title: 'כניסה', chartUrl: '', description: '', _key: 'other' }],
    }, '')).toBe(base);
    expect(backtestSettingsSnapshot(form, 'פריט')).not.toBe(base);
    expect(backtestSettingsSnapshot({ ...form, name: 'אחר' }, '')).not.toBe(base);
  });
});
