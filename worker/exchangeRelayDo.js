// Reads an exchange wallet from a Durable Object placed in the Middle East.
// A Worker runs in the Cloudflare location nearest the caller. Bybit (and
// other exchanges) block some countries, so a call that lands in the US
// fails while the same call from Israel works. The relay object is created
// with a location hint, so its fetch to the exchange leaves from that
// region whoever called the Worker. It keeps no storage; SQLite-backed only
// because that is what the Workers Free plan allows.

import { DurableObject } from 'cloudflare:workers';
import { readExchangeBalance } from './exchangeBalance.js';

export class ExchangeRelayDO extends DurableObject {
  // Returns { ok: true, balance, equity } or { ok: false, message }. A plain
  // object instead of a throw, so the message survives the RPC boundary.
  async balance(exchange, creds) {
    try {
      const wallet = await readExchangeBalance(exchange, creds);
      return { ok: true, balance: wallet.balance, equity: wallet.equity };
    } catch (err) {
      return { ok: false, message: String(err?.message || 'relay error').slice(0, 300) };
    }
  }
}
