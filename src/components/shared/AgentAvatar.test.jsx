// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import AgentAvatar from './AgentAvatar';

let root;
let el;
async function render(ui) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(ui); });
  return el.querySelector('[data-testid="coach-avatar"]');
}

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => {
  await act(async () => { root.unmount(); });
  el.remove();
});

const css = readFileSync(resolve(cwd(), 'src/index.css'), 'utf8');

describe('AgentAvatar', () => {
  it('draws an agent head with a visor and two eyes in the TradeOS blue/cyan', async () => {
    const avatar = await render(<AgentAvatar />);
    expect(avatar.getAttribute('aria-hidden')).toBe('true');
    expect(avatar.querySelector('svg')).toBeTruthy();
    expect(avatar.querySelectorAll('.agent-avatar__eyes rect')).toHaveLength(2);
    expect(avatar.querySelector('.agent-avatar__scan')).toBeTruthy();
    expect(avatar.querySelector('.agent-avatar__halo')).toBeTruthy();
    const html = avatar.innerHTML.toLowerCase();
    expect(html).toContain('#0ea5e9');
    expect(html).toContain('#06b6d4');
    // No emoji, no image file.
    expect(avatar.querySelector('img')).toBeNull();
    expect(avatar.textContent.trim()).toBe('');
  });

  it('is calm by default and looks around while thinking', async () => {
    const calm = await render(<AgentAvatar />);
    expect(calm.dataset.thinking).toBe('false');
    expect(calm.dataset.still).toBe('false');
    await act(async () => { root.render(<AgentAvatar thinking />); });
    expect(el.querySelector('[data-testid="coach-avatar"]').dataset.thinking).toBe('true');
  });

  it('stops moving when motion is reduced', async () => {
    const avatar = await render(<AgentAvatar still thinking />);
    expect(avatar.dataset.still).toBe('true');
    expect(avatar.classList.contains('agent-avatar--still')).toBe(true);
  });

  it('animates with CSS keyframes only, switched off for reduced motion', () => {
    for (const name of ['agent-float', 'agent-halo', 'agent-blink', 'agent-scan', 'agent-look']) {
      expect(css).toContain(`@keyframes ${name}`);
    }
    expect(css).toMatch(/\.agent-avatar\[data-thinking="true"\] \.agent-avatar__look \{ animation: agent-look/);
    expect(css).toMatch(/\.agent-avatar--still \*[\s\S]*?animation: none !important/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.agent-avatar \* \{ animation: none !important; \}/);
    // The app's own "stop motion" accessibility toggle stops it too.
    expect(css).toMatch(/\.a11y-stop-motion \.agent-avatar \* \{ animation: none !important; \}/);
  });
});
