import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { focusCls, inputCls } from './journalUi';
import { RulesChecklist } from './JournalSummary';
import {
  MAX_CUSTOM_RULES,
  RULE_LABEL_MAX,
  addRule,
  moveRule,
  remapCheckedRules,
  removeRule,
  updateRule,
} from '../../../utils/morningRules';

const iconBtn =
  'w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-lg border border-border-primary bg-bg-tertiary text-text-secondary hover:text-text-primary hover:border-border-hover disabled:opacity-40 disabled:pointer-events-none cursor-pointer';

function titleFor(source, planName) {
  if (source === 'custom') return 'הכללים שלי';
  if (source === 'plan') return `כללי התוכנית${planName ? `: ${planName}` : ''}`;
  return 'כללי מסחר';
}

// Today's rule commitments plus editing of the list itself: rename, add,
// delete, reorder. Editing is a separate mode so a tap on a rule still means
// "I commit to this today". The first edit saves the trader's own list; the
// trading plan is not changed.
export default function PlanRulesChecklist({
  rules,
  source,
  planName = '',
  checked,
  onCheckedChange,
  onSave,
  disabled = false,
}) {
  const labelId = useId();
  const list = Array.isArray(rules) ? rules : [];
  const selected = Array.isArray(checked) ? checked : [];
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState(list);
  const [adding, setAdding] = useState('');
  const [error, setError] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const signature = list.join('\n');

  useEffect(() => {
    setDrafts(signature ? signature.split('\n') : []);
    setPendingDelete(null);
  }, [signature]);

  const locked = disabled || busy;

  const persist = async (result) => {
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setError('');
    if (result.changed === false) return true;
    setBusy(true);
    try {
      await onSave(result.rules);
      onCheckedChange(remapCheckedRules(selected, result.rules, result.renamed));
      return true;
    } catch {
      setError('השמירה נכשלה. נסו שוב.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const commitLabel = async (index) => {
    if (locked) return;
    const result = updateRule(list, index, drafts[index] ?? '');
    const ok = await persist(result);
    if (!ok) setDrafts((prev) => prev.map((d, i) => (i === index ? list[index] : d)));
  };

  const submitAdd = async (event) => {
    event.preventDefault();
    if (locked) return;
    if (await persist(addRule(list, adding))) setAdding('');
  };

  const confirmDelete = async () => {
    if (pendingDelete == null || locked) return;
    if (await persist(removeRule(list, pendingDelete))) setPendingDelete(null);
  };

  const resetToPlan = async () => {
    if (locked) return;
    setError('');
    setBusy(true);
    try {
      await onSave(null);
      setEditing(false);
    } catch {
      setError('השמירה נכשלה. נסו שוב.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="plan-rules">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p id={labelId} className="text-sm font-semibold text-text-primary" data-testid="plan-rules-title">
          {titleFor(source, planName)}
        </p>
        <button
          type="button"
          data-testid="plan-rules-edit-toggle"
          aria-pressed={editing}
          disabled={locked}
          onClick={() => {
            setError('');
            setPendingDelete(null);
            setEditing((on) => !on);
          }}
          className={`h-9 px-2.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40 ${focusCls} ${
            editing ? 'bg-accent-primary text-bg-primary' : 'text-accent-primary hover:text-accent-hover'
          }`}
        >
          {editing ? 'סיום' : 'עריכת הכללים'}
        </button>
      </div>

      {!editing && source === 'default' && (
        <p className="text-[11px] text-text-muted leading-relaxed mb-2">
          כללי ברירת מחדל. אפשר לערוך אותם כאן, או{' '}
          <Link to="/plans" className={`text-accent-primary hover:text-accent-hover rounded ${focusCls}`}>להגדיר תוכנית מסחר</Link>.
        </p>
      )}

      {editing && (
        <p className="text-[11px] text-text-muted leading-relaxed mb-2" data-testid="plan-rules-edit-note">
          השינוי נשמר לחשבון ומופיע גם בימים הבאים. תוכנית המסחר עצמה לא משתנה.
        </p>
      )}

      {!editing && (
        list.length === 0 ? (
          <p className="text-sm text-text-muted rounded-xl border border-dashed border-border-primary px-3 py-3">
            אין כללים ברשימה. לחצו על "עריכת הכללים" כדי להוסיף.
          </p>
        ) : (
          <RulesChecklist rules={list} checked={selected} onChange={onCheckedChange} labelledBy={labelId} />
        )
      )}

      {editing && (
        <>
          {list.length === 0 ? (
            <p className="text-sm text-text-muted rounded-xl border border-dashed border-border-primary px-3 py-3">
              אין כללים ברשימה. הוסיפו את הראשון.
            </p>
          ) : (
            <ul className="space-y-1.5" aria-labelledby={labelId}>
              {list.map((rule, index) => {
                if (pendingDelete === index) {
                  return (
                    <li key={rule} className="flex items-center gap-2 rounded-xl border border-loss/40 bg-loss/10 px-3 py-2" data-testid={`plan-rule-confirm-${index}`}>
                      <p className="min-w-0 flex-1 text-sm text-text-primary truncate">{rule}</p>
                      <span className="text-xs text-text-secondary shrink-0">למחוק?</span>
                      <button
                        type="button"
                        data-testid="plan-rule-confirm-delete"
                        disabled={locked}
                        onClick={confirmDelete}
                        className={`h-9 px-2.5 rounded-lg text-xs font-semibold text-loss cursor-pointer disabled:opacity-40 ${focusCls}`}
                      >
                        מחק
                      </button>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => setPendingDelete(null)}
                        className={`h-9 px-2.5 rounded-lg text-xs font-semibold text-text-secondary cursor-pointer disabled:opacity-40 ${focusCls}`}
                      >
                        ביטול
                      </button>
                    </li>
                  );
                }
                return (
                  <li key={rule} className="flex items-center gap-1.5 min-w-0">
                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={drafts[index] ?? rule}
                        maxLength={RULE_LABEL_MAX}
                        disabled={locked}
                        aria-label={`עריכת הכלל: ${rule}`}
                        data-testid={`plan-rule-label-${index}`}
                        enterKeyHint="done"
                        autoComplete="off"
                        onChange={(event) => {
                          const value = event.target.value;
                          setDrafts((prev) => prev.map((d, i) => (i === index ? value : d)));
                          if (error) setError('');
                        }}
                        onBlur={() => { commitLabel(index); }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            event.currentTarget.blur();
                          } else if (event.key === 'Escape') {
                            setDrafts((prev) => prev.map((d, i) => (i === index ? rule : d)));
                            event.currentTarget.blur();
                          }
                        }}
                        className={`${inputCls} h-9 py-0`}
                      />
                    </div>
                    <button
                      type="button"
                      aria-label="הזז למעלה"
                      data-testid={`plan-rule-up-${index}`}
                      disabled={locked || index === 0}
                      onClick={() => persist(moveRule(list, index, -1))}
                      className={`${iconBtn} ${focusCls}`}
                    >
                      <ChevronUp className="w-4 h-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label="הזז למטה"
                      data-testid={`plan-rule-down-${index}`}
                      disabled={locked || index === list.length - 1}
                      onClick={() => persist(moveRule(list, index, 1))}
                      className={`${iconBtn} ${focusCls}`}
                    >
                      <ChevronDown className="w-4 h-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label={`מחיקת הכלל: ${rule}`}
                      data-testid={`plan-rule-delete-${index}`}
                      disabled={locked}
                      onClick={() => { setError(''); setPendingDelete(index); }}
                      className={`${iconBtn} hover:text-loss hover:border-loss/40 ${focusCls}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <form onSubmit={submitAdd} className="flex items-center gap-1.5 mt-2 min-w-0">
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={adding}
                maxLength={RULE_LABEL_MAX}
                disabled={locked || list.length >= MAX_CUSTOM_RULES}
                placeholder="כלל חדש"
                aria-label="כלל חדש"
                data-testid="plan-rule-add-input"
                enterKeyHint="done"
                autoComplete="off"
                onChange={(event) => {
                  setAdding(event.target.value);
                  if (error) setError('');
                }}
                className={`${inputCls} h-9 py-0`}
              />
            </div>
            <button
              type="submit"
              data-testid="plan-rule-add-submit"
              disabled={locked || list.length >= MAX_CUSTOM_RULES}
              className={`h-9 px-3 shrink-0 rounded-xl bg-accent-primary text-bg-primary text-sm font-semibold cursor-pointer disabled:opacity-40 ${focusCls}`}
            >
              הוסף
            </button>
          </form>

          {source === 'custom' && (
            <button
              type="button"
              data-testid="plan-rules-reset"
              disabled={locked}
              onClick={resetToPlan}
              className={`mt-2 text-xs font-medium text-text-secondary hover:text-text-primary cursor-pointer rounded disabled:opacity-40 ${focusCls}`}
            >
              חזרה לכללי התוכנית
            </button>
          )}
        </>
      )}

      {error && (
        <p role="alert" className="mt-1.5 text-xs text-loss" data-testid="plan-rules-error">{error}</p>
      )}
    </div>
  );
}
