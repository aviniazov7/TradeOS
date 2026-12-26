// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newVersionIsOut, onRefresh, refreshData } from './pageRefresh';
import { CLIMB_MS, restOfClimb } from './pullToRefresh';

const off = [];
const add = (load) => { off.push(onRefresh(load)); return load; };
afterEach(() => {
  off.splice(0).forEach((stop) => stop());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
});

describe('refreshData', () => {
  it('asks every loader again, and ends when the last one has answered', async () => {
    let answer;
    const quick = add(vi.fn());
    const late = add(vi.fn(() => new Promise((done) => { answer = done; })));
    let ended = false;
    const refresh = refreshData().then(() => { ended = true; });
    await new Promise((done) => { setTimeout(done); });
    expect(quick).toHaveBeenCalledTimes(1);
    expect(late).toHaveBeenCalledTimes(1);
    expect(ended).toBe(false);
    answer();
    await refresh;
  });

  it('is not stopped by a loader that fails', async () => {
    add(() => { throw new Error('at once'); });
    add(async () => { throw new Error('later'); });
    const last = add(vi.fn());
    await expect(refreshData()).resolves.not.toThrow();
    expect(last).toHaveBeenCalledTimes(1);
  });

  it('does not wait for a request that hangs', async () => {
    vi.useFakeTimers();
    add(() => new Promise(() => {}));
    let ended = false;
    refreshData(6_000).then(() => { ended = true; });
    await vi.advanceTimersByTimeAsync(5_900);
    expect(ended).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(ended).toBe(true);
  });

  it('leaves out a page that is closed', async () => {
    const load = vi.fn();
    onRefresh(load)();
    await refreshData();
    expect(load).not.toHaveBeenCalled();
  });
});

describe('newVersionIsOut', () => {
  const html = (name) => `<!doctype html><html><head><script type="module" crossorigin src="/assets/${name}"></script></head></html>`;
  // A script tag is all that is needed here. It is not run.
  window.happyDOM.settings.handleDisabledFileLoadingAsSuccess = true;
  const running = (name) => { document.head.innerHTML = `<script type="module" crossorigin src="/assets/${name}"></script>`; };
  const site = (body, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, text: async () => body })));

  it('compares the page with what the site serves now', async () => {
    running('index-AAA.js');
    site(html('index-AAA.js'));
    expect(await newVersionIsOut()).toBe(false);
    site(html('index-BBB.js'));
    expect(await newVersionIsOut()).toBe(true);
  });

  it('asks the site, and not the copy that the service worker keeps for offline', async () => {
    running('index-AAA.js');
    site(html('index-AAA.js'));
    await newVersionIsOut();
    const [url, options] = fetch.mock.calls[0];
    expect(options.cache).toBe('no-store');
    expect(new URL(url, 'https://example.com').searchParams.get('__tos_net')).toBe('1');
    const worker = readFileSync(resolve(cwd(), 'public/sw.js'), 'utf8');
    expect(worker).toContain("searchParams.get('__tos_net') === '1'");
    expect(worker).toContain('if (isShellRefetch(event.request)) return;');
  });

  it('says no when the site does not answer, or answers with another page', async () => {
    running('index-AAA.js');
    site('gone', false);
    expect(await newVersionIsOut()).toBe(false);
    site('<html><body>Sign in to this network</body></html>');
    expect(await newVersionIsOut()).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await newVersionIsOut()).toBe(false);
  });

  it('gives up on an answer that does not come', async () => {
    vi.useFakeTimers();
    running('index-AAA.js');
    vi.stubGlobal('fetch', vi.fn((url, { signal }) => new Promise((done, fail) => { signal.addEventListener('abort', () => fail(new Error('aborted'))); })));
    const answer = newVersionIsOut(4_000);
    await vi.advanceTimersByTimeAsync(4_100);
    expect(await answer).toBe(false);
  });
});

describe('the climb of the line', () => {
  it('always ends when the line is whole, and never before one climb', () => {
    expect(restOfClimb(0)).toBe(CLIMB_MS);
    expect(restOfClimb(200)).toBe(CLIMB_MS - 200);
    expect(restOfClimb(CLIMB_MS)).toBe(0);
    expect(restOfClimb(CLIMB_MS + 1)).toBe(CLIMB_MS - 1);
  });

  it('is as long in the styles as it is here', () => {
    const css = readFileSync(resolve(cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain(`animation: brand-climb ${CLIMB_MS / 1000}s ease-in-out infinite;`);
  });
});
