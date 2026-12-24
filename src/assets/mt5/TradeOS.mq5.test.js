import { describe, expect, it } from 'vitest';
import program from './TradeOS.mq5?raw';
import setup from '../../components/exchange/Mt5SetupDialog.jsx?raw';
import { readMt5Message } from '../../utils/mt5Positions';
import server from '../../../worker/mt5Sync.js?raw';

// The program runs inside the user's MetaTrader, where no test of ours runs.
// What it promises the user, and what the server and the setup screen expect
// from it, is checked here on its text.

const count = (text, part) => text.split(part).length - 1;

describe('TradeOS.mq5', () => {
  it('never trades, and calls nothing outside MetaTrader', () => {
    for (const word of ['OrderSend', 'OrderSendAsync', 'OrderCheck', 'CTrade', 'PositionClose', 'PositionModify', 'OrderDelete', 'OrderModify', '#import', '#include', 'FileOpen', 'SendFTP', 'SendMail', 'ShellExecute']) {
      expect([word, program.includes(word)]).toEqual([word, false]);
    }
    expect(count(program, 'WebRequest("')).toBe(1);
  });

  it('is plain ASCII, so an editor in any language opens it', () => {
    // eslint-disable-next-line no-control-regex
    expect(program.match(/[^\x09\x0a\x0d\x20-\x7e]/g)).toBeNull();
  });

  it('holds a place for the address and for the key, once each, and no real key', () => {
    expect(count(program, '__TRADEOS_ADDRESS__')).toBe(1);
    expect(count(program, '__TRADEOS_KEY__')).toBe(1);
    expect(program.includes('tosmt5_')).toBe(false);
  });

  it('writes the fields the server reads, and no others', () => {
    const read = new Set();
    const watch = (value) => new Proxy(value, {
      get(target, name) {
        read.add(name);
        return target[name];
      },
    });
    const deal = watch({ deal: '7', time: 1, type: 'buy', entry: 'in', volume: 1, price: 1 });
    readMt5Message(watch({
      account: watch({ login: '1', server: 'Broker-Live' }),
      time: watch({}),
      symbols: [watch({ name: 'XAUUSD' })],
      positions: [watch({ id: '1', symbol: 'XAUUSD', deals: [deal] })],
    }));
    const written = new Set([...program.matchAll(/\\"(\w+)\\":/g)].map(([, name]) => name));
    expect([...written].sort()).toEqual([...read].sort());
  });

  it('reads the names the server answers with, at the address the server listens on', () => {
    expect(program).toContain('TRADEOS_ADDRESS+"/api/v1/mt5/sync"');
    expect(server).toContain("path === '/api/v1/mt5/sync'");
    const read = [...program.matchAll(/Field\(answer,"(\w+)"\)/g)].map(([, name]) => name);
    expect([...new Set(read)].sort()).toEqual(['added', 'from', 'message', 'more', 'ok', 'wait']);
    for (const name of read) expect([name, new RegExp(`\\b${name}\\b[:,]`).test(server)]).toEqual([name, true]);
  });

  it('names the MetaTrader menus the way the setup screen does', () => {
    expect(program).toContain('Tools > Options > Expert Advisors');
    expect(setup).toContain("['Tools', 'Options', 'Expert Advisors']");
    expect(program).toContain('Help > Check Desktop Updates > Latest Release Version');
    expect(setup).toContain("['Help', 'Check Desktop Updates', 'Latest Release Version']");
    for (const text of ['Allow WebRequest for listed URL', 'One step left', 'No connection to TradeOS']) {
      expect(program).toContain(text);
      expect(setup).toContain(text);
    }
  });
});
