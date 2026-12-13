// @vitest-environment happy-dom
// Shared components reset their own state when they open or close. These
// tests pin those resets.
import { act } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionGlobalConfig, domAnimation } from 'framer-motion';
import MultiSelector from './MultiSelector';
import StrategySelector from './StrategySelector';
import TimeframeSelector from './TimeframeSelector';
import ConfirmDialog from './ConfirmDialog';
import ArchiveAnimation from '../journal/ArchiveAnimation';

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => { MotionGlobalConfig.skipAnimations = false; });

let root = null;
let host = null;
afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  host?.remove();
  root = null;
  host = null;
  vi.useRealTimers();
});

async function render(node) {
  if (!root) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  }
  await act(async () => { root.render(<LazyMotion features={domAnimation} strict>{node}</LazyMotion>); });
}
const buttons = () => [...document.querySelectorAll('button')];
const byText = (text) => buttons().find((b) => b.textContent.trim() === text);
const trigger = (text) => buttons().find((b) => b.textContent.includes(text));
const click = async (el) => { await act(async () => { el.click(); }); };
const addInput = (placeholder) => document.querySelector(`input[placeholder="${placeholder}"]`);

describe.each([
  ['MultiSelector', () => <MultiSelector values={[]} onChange={() => {}} options={['Spring']} onAdd={() => {}} />, 'שם...'],
  ['StrategySelector', () => <StrategySelector value="" onChange={() => {}} strategies={['Spring']} onAdd={() => {}} />, 'שם אסטרטגיה...'],
  ['TimeframeSelector', () => <TimeframeSelector value="" onChange={() => {}} timeframes={['1H']} onAdd={() => {}} />, '5m, 2H, 1D...'],
])('%s', (_name, element, placeholder) => {
  it('drops the add view when the menu closes', async () => {
    await render(element());
    await click(trigger('בחר...'));
    await click(byText('מותאם אישית'));
    expect(addInput(placeholder)).toBeTruthy();
    await click(trigger('בחר...'));
    await click(trigger('בחר...'));
    expect(addInput(placeholder)).toBeNull();
    expect(byText('מותאם אישית')).toBeTruthy();
  });
});

describe('MultiSelector placement', () => {
  it('measures the trigger in the click that opens the menu', async () => {
    await render(<MultiSelector values={[]} onChange={() => {}} options={['Spring']} />);
    const btn = trigger('בחר...');
    btn.getBoundingClientRect = () => ({ left: 20, right: 220, top: 100, bottom: 140, width: 200, height: 40 });
    await click(btn);
    const menu = document.querySelector('[data-popover] > div');
    expect(menu.style.left).toBe('20px');
    expect(menu.style.width).toBe('200px');
    expect(menu.style.top).toBe('144px');
  });
});

describe('ConfirmDialog', () => {
  it('enables the confirm button again each time it opens', async () => {
    const props = { onClose: () => {}, onConfirm: () => new Promise(() => {}), confirmText: 'מחק' };
    await render(<ConfirmDialog {...props} isOpen />);
    await click(byText('מחק'));
    expect(byText('...').disabled).toBe(true);
    await render(<ConfirmDialog {...props} isOpen={false} />);
    await render(<ConfirmDialog {...props} isOpen />);
    expect(byText('מחק').disabled).toBe(false);
  });
});

describe('ArchiveAnimation', () => {
  it('finishes on time even when the parent re-renders with a new onComplete', async () => {
    vi.useFakeTimers();
    const done = vi.fn();
    await render(<ArchiveAnimation isOpen journalName="A" onComplete={() => done()} />);
    await act(async () => { vi.advanceTimersByTime(1000); });
    // A parent re-render passes a new inline callback.
    await render(<ArchiveAnimation isOpen journalName="A" onComplete={() => done()} />);
    await act(async () => { vi.advanceTimersByTime(600); });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('runs again from the start the next time it opens', async () => {
    vi.useFakeTimers();
    const done = vi.fn();
    await render(<ArchiveAnimation isOpen journalName="A" onComplete={done} />);
    await act(async () => { vi.advanceTimersByTime(1600); });
    await render(<ArchiveAnimation isOpen={false} journalName="A" onComplete={done} />);
    await render(<ArchiveAnimation isOpen journalName="A" onComplete={done} />);
    await act(async () => { vi.advanceTimersByTime(1599); });
    expect(done).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(done).toHaveBeenCalledTimes(2);
  });
});
