import { describe, expect, it } from 'vitest';
import { mt5Account, mt5Connections, mt5Problem, mt5Started, mt5State, onMac } from './mt5Connection';

const NOW = Date.parse('2026-12-23T18:00:00Z');
const ago = (minutes) => new Date(NOW - minutes * 60_000);
const row = (more) => ({ id: 'a', scope: 'mt5', revokedAt: null, journalId: 'j1', problem: '', ...more });

describe('MetaTrader 5 connections', () => {
  it('are the active mt5 keys, not every key of the account', () => {
    const rows = [row({ id: 'a' }), row({ id: 'b', revokedAt: ago(5) }), row({ id: 'c', scope: undefined }), { id: 'd' }];
    expect(mt5Connections(rows).map(({ id }) => id)).toEqual(['a']);
    expect(mt5Connections(null)).toEqual([]);
  });

  it('wait until the program was heard from once', () => {
    expect(mt5State(row(), NOW)).toBe('waiting');
    expect(mt5State(row({ lastSeenAt: null }), NOW)).toBe('waiting');
    expect(mt5Started(row())).toBe(false);
    expect(mt5Started(null)).toBe(false);
    expect(mt5Started(row({ lastSeenAt: ago(9999) }))).toBe(true);
  });

  it('stay connected between the hourly reports, and are away after them', () => {
    expect(mt5State(row({ lastSeenAt: ago(0) }), NOW)).toBe('connected');
    expect(mt5State(row({ lastSeenAt: ago(74) }), NOW)).toBe('connected');
    expect(mt5State(row({ lastSeenAt: ago(76) }), NOW)).toBe('away');
    // The clock of this computer may be behind the server's.
    expect(mt5State(row({ lastSeenAt: ago(-3) }), NOW)).toBe('connected');
  });

  it('read a time from Firestore and from a string', () => {
    expect(mt5State(row({ lastSeenAt: { toDate: () => ago(10) } }), NOW)).toBe('connected');
    expect(mt5State(row({ lastSeenAt: ago(10).toISOString() }), NOW)).toBe('connected');
    expect(mt5State(row({ lastSeenAt: 'not a time' }), NOW)).toBe('waiting');
  });

  it('ask for something only when the owner can do it', () => {
    expect(mt5State(row({ lastSeenAt: ago(1), problem: 'account' }), NOW)).toBe('problem');
    expect(mt5State(row({ lastSeenAt: ago(1), problem: 'journal' }), NOW)).toBe('problem');
    // Too many trades in one day passes by itself.
    expect(mt5State(row({ lastSeenAt: ago(1), problem: 'limit' }), NOW)).toBe('connected');
    expect(mt5Problem(row({ problem: 'account' }))).toContain('חשבון מסחר אחר');
    expect(mt5Problem(row({ problem: 'journal' }))).toContain('היומן של החיבור הזה נמחק');
    expect(mt5Problem(row({ problem: 'limit' }))).toContain('מחר');
    expect(mt5Problem(row())).toBe('');
    expect(mt5Problem(row({ problem: 'something new' }))).toBe('');
  });

  it('name the account without its number', () => {
    expect(mt5Account(row({ account: { broker: 'Broker Ltd', lastDigits: '2345', demo: true } }))).toEqual({ broker: 'Broker Ltd', digits: '2345', demo: true });
    expect(mt5Account(row())).toEqual({ broker: '', digits: '', demo: false });
    expect(mt5Account(null)).toEqual({ broker: '', digits: '', demo: false });
  });
});

describe('onMac', () => {
  it('knows a Mac from an iPad and from Windows', () => {
    expect(onMac({ platform: 'MacIntel', maxTouchPoints: 0 })).toBe(true);
    expect(onMac({ userAgentData: { platform: 'macOS' }, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(true);
    expect(onMac({ platform: 'MacIntel', maxTouchPoints: 5 })).toBe(false);
    expect(onMac({ platform: 'Win32', maxTouchPoints: 10 })).toBe(false);
    expect(onMac({ platform: 'iPhone', maxTouchPoints: 5 })).toBe(false);
    expect(onMac({})).toBe(false);
    expect(onMac(null)).toBe(false);
  });
});
