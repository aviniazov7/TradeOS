// @vitest-environment happy-dom
// The goals of the development map: what there is now, and then the goal, in words.
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { Milestones } from './JourneyParts';

let root;
let host;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => { root.unmount(); }); host.remove(); });

const goal = (id, data) => ({ id, label: id, progress: 50, done: false, ...data });

describe('Milestones', () => {
  it('writes the goal in words, with no sign that turns around in Hebrew', async () => {
    const nextMilestones = [
      goal('trades', { current: 32, target: 50 }),
      goal('losses', { current: 13, target: 10, unit: '%', lower: true }),
      goal('plan', { kind: 'bool', current: 0, target: 1 }),
      goal('score', { current: null, target: 50 }),
    ];
    await act(async () => { root.render(<Milestones assessment={{ nextStage: { name: 'שלב' }, nextMilestones }} />); });
    const rows = [...host.querySelectorAll('li')].map((row) => row.textContent);
    expect(rows).toEqual(['trades32 · יעד 50', 'losses13% · יעד עד 10%', 'planחסר', 'scoreלא נמדד · יעד 50']);
    expect(host.textContent).not.toMatch(/[≤≥]/);
  });
});
