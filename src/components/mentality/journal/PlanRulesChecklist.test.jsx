// @vitest-environment happy-dom
import { act, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import PlanRulesChecklist from './PlanRulesChecklist';
import { effectiveRules, normalizeRulesDoc } from '../../../utils/morningRules';

const PLAN = { rules: ['Stop before entry', 'Max daily loss 2%', 'No revenge trades'], source: 'plan', planName: 'Swing' };

function Harness({ initialChecked = ['Stop before entry', 'No revenge trades'], failSave = false, saves }) {
  const [doc, setDoc] = useState(null);
  const [checked, setChecked] = useState(initialChecked);
  const shown = useMemo(() => effectiveRules(doc, PLAN), [doc]);
  return (
    <MemoryRouter>
      <div dir="rtl">
        <PlanRulesChecklist
          rules={shown.rules}
          source={shown.source}
          planName={shown.planName}
          checked={checked}
          onCheckedChange={setChecked}
          onSave={async (rules) => {
            saves?.push(rules);
            if (failSave) throw new Error('offline');
            setDoc(normalizeRulesDoc({ rules }));
          }}
        />
        <output data-testid="checked">{checked.join('|')}</output>
      </div>
    </MemoryRouter>
  );
}

async function render(node) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(node); });
  return {
    host,
    q: (id) => host.querySelector(`[data-testid="${id}"]`),
    async unmount() { await act(async () => { root.unmount(); }); host.remove(); },
  };
}

function typeInto(input, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

const checkboxes = (host) => [...host.querySelectorAll('[role="checkbox"]')].map((b) => b.textContent);

describe('PlanRulesChecklist', () => {
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

  it('shows the plan rules as checkboxes until the trader edits', async () => {
    const view = await render(<Harness />);
    expect(view.q('plan-rules-title').textContent).toBe('כללי התוכנית: Swing');
    expect(checkboxes(view.host)).toEqual(PLAN.rules);
    const second = view.host.querySelectorAll('[role="checkbox"]')[1];
    await act(async () => { second.click(); });
    expect(view.q('checked').textContent).toBe('Stop before entry|No revenge trades|Max daily loss 2%');
    await view.unmount();
  });

  it('adds, renames (keeping the check), reorders and deletes', async () => {
    const saves = [];
    const view = await render(<Harness saves={saves} />);
    await act(async () => { view.q('plan-rules-edit-toggle').click(); });
    expect(view.q('plan-rules-edit-note')).not.toBeNull();

    // Add
    await act(async () => { typeInto(view.q('plan-rule-add-input'), 'Journal every trade'); });
    await act(async () => { view.q('plan-rule-add-submit').click(); });
    expect(saves.at(-1)).toEqual([...PLAN.rules, 'Journal every trade']);
    expect(view.q('plan-rules-title').textContent).toBe('הכללים שלי');

    // Rename a checked rule: the check moves to the new text
    const first = view.q('plan-rule-label-0');
    await act(async () => { first.focus(); typeInto(first, 'Stop set before entry'); });
    await act(async () => { first.blur(); });
    expect(saves.at(-1)[0]).toBe('Stop set before entry');
    expect(view.q('checked').textContent).toBe('Stop set before entry|No revenge trades');

    // Move the last rule up
    await act(async () => { view.q('plan-rule-up-3').click(); });
    expect(saves.at(-1)).toEqual(['Stop set before entry', 'Max daily loss 2%', 'Journal every trade', 'No revenge trades']);

    // Delete asks first, then drops the rule and its check
    await act(async () => { view.q('plan-rule-delete-3').click(); });
    expect(view.q('plan-rule-confirm-3')).not.toBeNull();
    await act(async () => { view.q('plan-rule-confirm-delete').click(); });
    expect(saves.at(-1)).toEqual(['Stop set before entry', 'Max daily loss 2%', 'Journal every trade']);
    expect(view.q('checked').textContent).toBe('Stop set before entry');

    // Done: back to checkboxes with the edited list
    await act(async () => { view.q('plan-rules-edit-toggle').click(); });
    expect(checkboxes(view.host)).toEqual(['Stop set before entry', 'Max daily loss 2%', 'Journal every trade']);
    await view.unmount();
  });

  it('rejects a duplicate and restores the text', async () => {
    const saves = [];
    const view = await render(<Harness saves={saves} />);
    await act(async () => { view.q('plan-rules-edit-toggle').click(); });
    const first = view.q('plan-rule-label-0');
    await act(async () => { first.focus(); typeInto(first, 'Max daily loss 2%'); });
    await act(async () => { first.blur(); });
    expect(saves).toHaveLength(0);
    expect(view.q('plan-rules-error').textContent).toBe('הכלל כבר ברשימה');
    expect(view.q('plan-rule-label-0').value).toBe('Stop before entry');
    await view.unmount();
  });

  it('goes back to the plan rules', async () => {
    const saves = [];
    const view = await render(<Harness saves={saves} />);
    await act(async () => { view.q('plan-rules-edit-toggle').click(); });
    expect(view.q('plan-rules-reset')).toBeNull();
    await act(async () => { view.q('plan-rule-delete-1').click(); });
    await act(async () => { view.q('plan-rule-confirm-delete').click(); });
    expect(view.q('plan-rules-title').textContent).toBe('הכללים שלי');
    await act(async () => { view.q('plan-rules-reset').click(); });
    expect(saves.at(-1)).toBeNull();
    expect(view.q('plan-rules-title').textContent).toBe('כללי התוכנית: Swing');
    expect(checkboxes(view.host)).toEqual(PLAN.rules);
    await view.unmount();
  });

  it('shows an error and keeps the list when saving fails', async () => {
    const view = await render(<Harness failSave />);
    await act(async () => { view.q('plan-rules-edit-toggle').click(); });
    await act(async () => { typeInto(view.q('plan-rule-add-input'), 'New'); });
    await act(async () => { view.q('plan-rule-add-submit').click(); });
    expect(view.q('plan-rules-error').textContent).toBe('השמירה נכשלה. נסו שוב.');
    expect(view.q('plan-rule-add-input').value).toBe('New');
    expect(view.q('plan-rules-title').textContent).toBe('כללי התוכנית: Swing');
    expect(view.q('checked').textContent).toBe('Stop before entry|No revenge trades');
    await view.unmount();
  });

  it('points to the plans page while on the default rules', async () => {
    const view = await render(
      <MemoryRouter>
        <PlanRulesChecklist rules={['A']} source="default" checked={[]} onCheckedChange={vi.fn()} onSave={vi.fn()} />
      </MemoryRouter>,
    );
    expect(view.q('plan-rules-title').textContent).toBe('כללי מסחר');
    expect(view.host.querySelector('a[href="/plans"]')).not.toBeNull();
    await view.unmount();
  });
});
