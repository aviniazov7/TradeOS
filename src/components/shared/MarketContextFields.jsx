import { useId } from 'react';
import { useUserSetupTypes } from '../../hooks/useUserSetupTypes';
import { CONTEXT_LABELS, DIRECTION_BIASES, MARKET_REGIMES, cleanContext } from '../../utils/tradeContext';
import { BIAS_TONES } from './biasTones';
import StrategySelector from './StrategySelector';

function Label({ name, hebrew, children }) {
  return (
    <div className="mb-1 flex min-h-[18px] items-center gap-1.5 text-[11px] text-text-muted">
      <span className="text-text-secondary">{name}</span>
      <span>{hebrew}</span>
      {children}
    </div>
  );
}

const PLAIN = {
  chosen: 'border-accent-primary/30 bg-accent-primary/15 text-accent-primary',
  rest: 'border-border-primary bg-bg-tertiary text-text-muted hover:text-text-primary',
};

// One answer out of a few. Pressing the chosen one again clears it. A saved answer
// that is not in the list is shown as well, so that editing a trade does not lose it.
function Chips({ name, options, value, onChange, tones = {} }) {
  const shown = value && !options.includes(value) ? [...options, value] : options;
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={name}>
      {shown.map((option) => {
        const chosen = value === option;
        const tone = tones[option] || PLAIN;
        return (
          <button key={option} type="button" aria-pressed={chosen} onClick={() => onChange(chosen ? '' : option)}
            className={`h-8 cursor-pointer rounded-lg border px-3 text-[11px] font-medium transition-colors ${chosen ? tone.chosen : tone.rest}`}>
            {option}
          </button>
        );
      })}
    </div>
  );
}

/** The setup type: a list the trader can add to. `label` and `placeholder` are for a form that names its fields by itself. */
export function SetupSelect({ value, onChange, label, placeholder }) {
  const { allSetupTypes, addSetupType, removeSetupType } = useUserSetupTypes();
  return (
    <StrategySelector
      label={label}
      placeholder={placeholder}
      value={value.setupType}
      onChange={(name) => onChange('setupType', cleanContext(name))}
      strategies={allSetupTypes}
      onAdd={(name) => addSetupType(cleanContext(name))}
      onRemove={removeSetupType}
      addLabel="סוג משלך"
      inputPlaceholder="שם הסוג..."
      emptyText="אין סוגים"
    />
  );
}

/**
 * The market a trade was taken in, for the trade form. The backtest form asks the
 * same in places of its own. None of
 * it is required, and every answer can be cleared again. `value` is the form, and
 * `onChange` gets the field and its new answer.
 */
export default function MarketContextFields({ value, onChange, className = '' }) {
  const titleId = useId();
  return (
    <div className={className} role="group" aria-labelledby={titleId} data-testid="market-context">
      <p className="mb-2 text-[11px] leading-relaxed text-text-muted">
        <span id={titleId} className="font-semibold text-text-primary">הקשר שוק</span>
        {' · '}לא חובה, עוזר לראות בסטטיסטיקות מתי אתה מרוויח
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <div>
          <Label name={CONTEXT_LABELS.marketRegime} hebrew="מצב השוק" />
          <Chips name={CONTEXT_LABELS.marketRegime} options={MARKET_REGIMES}
            value={value.marketRegime} onChange={(next) => onChange('marketRegime', next)} />
        </div>
        <div className="w-full sm:w-52">
          <Label name={CONTEXT_LABELS.setupType} hebrew="סוג הסטאפ">
            {value.setupType && (
              <button type="button" onClick={() => onChange('setupType', '')} aria-label={`ניקוי ${CONTEXT_LABELS.setupType}`}
                className="ms-auto cursor-pointer text-accent-primary hover:underline">
                נקה
              </button>
            )}
          </Label>
          <SetupSelect value={value} onChange={onChange} />
        </div>
        <div>
          <Label name={CONTEXT_LABELS.directionBias} hebrew="הכיוון שציפית לו" />
          <Chips name={CONTEXT_LABELS.directionBias} options={DIRECTION_BIASES} tones={BIAS_TONES}
            value={value.directionBias} onChange={(next) => onChange('directionBias', next)} />
        </div>
      </div>
    </div>
  );
}
