// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, domAnimation } from 'framer-motion';
import FearGreedGauge from './FearGreedGauge';
import { refreshData } from '../../utils/pageRefresh';

let el;
let root;
const index = (value) => ({ ok: true, json: async () => ({ data: [{ value: String(value), value_classification: 'Fear', timestamp: '1700000000' }] }) });

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const finished = Promise.resolve();
  window.HTMLElement.prototype.animate = () => ({ cancel() {}, finish() {}, play() {}, pause() {}, addEventListener() {}, removeEventListener() {}, finished, ready: finished, currentTime: 0, playState: 'finished' });
});
beforeEach(() => {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('changes in its place when the page is pulled down, and stays when the answer does not come', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => index(31)));
  await act(async () => { root.render(<LazyMotion features={domAnimation} strict><FearGreedGauge /></LazyMotion>); });
  expect(el.textContent).toContain('31');
  fetch.mockResolvedValue(index(47));
  await act(async () => { await refreshData(); });
  expect(el.textContent).toContain('47');
  fetch.mockRejectedValue(new Error('offline'));
  await act(async () => { await refreshData(); });
  expect(el.textContent).toContain('47');
  expect(el.textContent).not.toContain('לא ניתן לטעון');
});

it('says that there is no index when the first answer does not come', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  await act(async () => { root.render(<LazyMotion features={domAnimation} strict><FearGreedGauge /></LazyMotion>); });
  expect(el.textContent).toContain('לא ניתן לטעון מד פחד');
});
