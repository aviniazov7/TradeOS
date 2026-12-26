import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { saveCalendar } from '../../scripts/save-calendar.mjs';
import { CALENDAR_REFRESH_MS, CALENDAR_UPSTREAM } from '../../worker/calendarFeed.js';

// Tuesday 10/11/2026, and a made-up week.
const NOW = Date.parse('2026-11-10T12:00:00Z');
const WEEK = [{ title: 'Core CPI m/m', country: 'USD', date: '2026-11-12T08:30:00-05:00', impact: 'High', forecast: '0.3%', previous: '0.2%' }];
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

function net(source, kvStatus = 200) {
  return vi.fn(async (url) => (url === CALENDAR_UPSTREAM ? source() : new Response('{}', { status: kvStatus })));
}
const run = (fetchImpl, more) => saveCalendar({ namespaces: ['one', 'two'], account: 'acc', token: 'secret', now: NOW, fetchImpl, ...more });

describe('the download of the economic calendar on GitHub', () => {
  it('puts the week in each KV, in the shape the Worker reads', async () => {
    const fetchImpl = net(() => new Response(JSON.stringify(WEEK)));
    expect(await run(fetchImpl)).toEqual({ saved: true, count: 1 });
    const puts = fetchImpl.mock.calls.slice(1);
    expect(puts.map(([url]) => url)).toEqual(['one', 'two'].map((id) => `https://api.cloudflare.com/client/v4/accounts/acc/storage/kv/namespaces/${id}/values/calendar%3Aweek?expiration_ttl=691200`));
    expect(puts[0][1].method).toBe('PUT');
    expect(JSON.parse(puts[0][1].body)).toEqual({ at: NOW, events: WEEK });
  });

  it('leaves what is saved when the source refuses, or still has the week that ended', async () => {
    const refused = net(() => new Response('<html>Request Denied</html>', { status: 429 }));
    expect(await run(refused)).toEqual({ saved: false, reason: 'upstream 429' });
    const old = net(() => new Response(JSON.stringify(WEEK)));
    expect(await run(old, { now: NOW + 7 * 24 * 60 * 60 * 1000 })).toEqual({ saved: false, reason: 'old-week' });
    for (const fetchImpl of [refused, old]) expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('fails when KV refuses, without the token in the message', async () => {
    const error = await run(net(() => new Response(JSON.stringify(WEEK)), 403)).catch((err) => err);
    expect(error.message).toBe('KV one answered 403');
    await expect(run(net(() => new Response('[]')), { token: '' })).rejects.toThrow('CLOUDFLARE_API_TOKEN');
  });

  it('fills the same KV stores the Workers read, production from main only', () => {
    const workflow = read('.github/workflows/calendar.yml');
    const [production, staging] = [...read('wrangler.jsonc').matchAll(/"ALERTS_KV", "id": "([0-9a-f]{32})"/g)].map(([, id]) => id);
    expect(workflow).toContain(`STAGING_KV: ${staging}`);
    expect(workflow).toContain(`github.ref == 'refs/heads/main' && '${production}' || ''`);
    expect(workflow).not.toContain('pull_request');
  });

  it('runs more often than the Worker counts a list as old', () => {
    const hours = Number(read('.github/workflows/calendar.yml').match(/cron: '\d+ \*\/(\d+) \* \* \*'/)[1]);
    expect(CALENDAR_REFRESH_MS).toBeGreaterThan((hours + 1) * 60 * 60 * 1000);
  });
});
