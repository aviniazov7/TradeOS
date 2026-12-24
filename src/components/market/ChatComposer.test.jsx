// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import ChatComposer from './ChatComposer';

let el;
let root;
let height;
let resized;
const html = document.documentElement;

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(async () => {
  height = 66;
  vi.spyOn(window.HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);
  vi.stubGlobal('ResizeObserver', class {
    constructor(tell) { resized = tell; }
    observe() {}
    disconnect() { resized = null; }
  });
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(<MemoryRouter><ChatComposer fileRef={{ current: null }} value="" onChange={() => {}} onPicture={() => {}} onSend={() => {}} ready /></MemoryRouter>);
  });
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('tells how tall it is, so that the accessibility button of a phone sits above it', async () => {
  expect(html.dataset.chatBox).toBe('');
  expect(html.style.getPropertyValue('--chat-box')).toBe('66px');
  // A long question, or a picture beside it.
  height = 154;
  await act(async () => { resized(); });
  expect(html.style.getPropertyValue('--chat-box')).toBe('154px');
});

it('gives the corner back when the chat is left', async () => {
  await act(async () => { root.render(null); });
  expect(html.dataset.chatBox).toBeUndefined();
  expect(html.style.getPropertyValue('--chat-box')).toBe('');
  expect(resized).toBeNull();
});
