import { Fragment } from 'react';
import { textParts } from '../../utils/dataChat/textParts';

// One answer of the data chat: the words, the numbers in a table, and under them what they
// are based on. The words come from the AI or from the code. Everything else is from the code.

const HEBREW = /[א-ת]/;
const TONES = { profit: 'text-profit font-medium', loss: 'text-loss font-medium' };

// Why the words are not from the AI.
const WHY = {
  down: 'ה-AI לא זמין כרגע, ולכן זו התשובה שהמערכת חישבה.',
  limit: 'שאלות ה-AI להיום נגמרו, ולכן זו התשובה שהמערכת חישבה.',
  refused: 'התשובה של ה-AI לא עברה את הבדיקה מול הנתונים, ולכן זו התשובה שהמערכת חישבה.',
};

/** Plain text on the screen, with the sign of every number and every English name in place. */
export function Isolated({ text, names }) {
  return textParts(text, names).map((part, i) => {
    if (part.kind === 'text') return <Fragment key={i}>{part.text}</Fragment>;
    const number = part.kind === 'run' && !/[A-Za-z]{2}/.test(part.text);
    return <bdi key={i} dir={part.kind === 'run' ? 'ltr' : 'auto'} className={number ? 'num-ltr' : undefined}>{part.text}</bdi>;
  });
}

function Cell({ cell: { text, tone, note, wide }, first }) {
  const words = HEBREW.test(text);
  const look = wide ? 'min-w-[15rem] whitespace-normal' : first ? 'max-w-[13rem] whitespace-normal break-words' : 'whitespace-nowrap';
  return (
    <td className={`px-3 py-2 align-middle border-b border-border-primary/40 ${look} ${TONES[tone] || 'text-text-secondary'}`}>
      <bdi dir={words || wide ? 'auto' : 'ltr'}>{text}</bdi>
      {note && <span className="text-[11px] text-text-muted"> ({note})</span>}
    </td>
  );
}

function AnswerTable({ table: { head, rows } }) {
  return (
    <div className="my-2 max-w-full overflow-x-auto overscroll-x-contain rounded-xl border border-border-primary">
      <table dir="rtl" className="w-max min-w-full border-collapse text-[12px] leading-snug text-right tabular-nums">
        <thead>
          <tr>
            {head.map((title, x) => (
              <th key={x} scope="col" className="px-3 py-2 text-[11px] font-semibold tracking-wide text-text-muted whitespace-nowrap bg-bg-tertiary border-b border-border-primary">
                <bdi>{title}</bdi>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, y) => (
            <tr key={y} className={y % 2 ? 'bg-bg-tertiary/40' : undefined}>
              {row.map((cell, x) => <Cell key={x} cell={cell} first={x === 0} />)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DataAnswer({ item: { a, by, why, names, table, basis, caveats } }) {
  return (
    <>
      {a.split('\n').map((line, i) => <p key={i} className={i ? 'mt-1.5' : undefined}><Isolated text={line} names={names} /></p>)}
      {table && <AnswerTable table={table} />}
      {basis.length > 0 && (
        <div className="mt-2.5 pt-2 border-t border-border-primary/60 space-y-1 text-[11px] leading-relaxed text-text-muted">
          <p>
            <span className="font-semibold text-text-secondary">מבוסס על: </span>
            {basis.map((part, i) => <Fragment key={i}>{i > 0 && ' · '}<bdi><Isolated text={part} names={names} /></bdi></Fragment>)}
          </p>
          {caveats.map((text, i) => <p key={i}><Isolated text={`${text}.`} names={names} /></p>)}
          {by === 'code' && WHY[why] && <p>{WHY[why]}</p>}
        </div>
      )}
    </>
  );
}
