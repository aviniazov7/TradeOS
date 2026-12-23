import { useMemo, useState } from 'react';
import {
  buildWhatIfBook, emptyWhatIfRules, normalizeWhatIfRules, runWhatIf,
  suggestWhatIfRules, whatIfAmounts, whatIfWithoutOptions,
} from '../../utils/whatIf';
import WhatIfRules from './WhatIfRules';
import { WhatIfDetails, WhatIfHeadline } from './WhatIfResult';

const storageKey = (journalId) => `tj_whatif_${journalId || 'all'}`;

function readSaved(journalId) {
  try { return normalizeWhatIfRules(JSON.parse(localStorage.getItem(storageKey(journalId)))); } catch { return emptyWhatIfRules(); }
}

function save(journalId, rules) {
  try { localStorage.setItem(storageKey(journalId), JSON.stringify(rules)); } catch { /* private mode */ }
}

// "מה היה קורה אם": pick a rule and see what it would have done to the trades
// that are already closed. The money stays in view while the rules scroll:
// above them on a phone, beside them on a desktop.
export default function WhatIfPanel({ trades, journalId, onUseRule }) {
  const book = useMemo(() => buildWhatIfBook(trades), [trades]);
  const amounts = useMemo(() => whatIfAmounts(book), [book]);
  const suggestions = useMemo(() => suggestWhatIfRules(book), [book]);
  const options = useMemo(() => whatIfWithoutOptions(book), [book]);
  const [rules, setRules] = useState(() => readSaved(journalId));
  const result = useMemo(() => runWhatIf(book, rules), [book, rules]);
  const change = (next) => { setRules(next); save(journalId, next); };

  return (
    <section
      aria-label="מה היה קורה אם"
      data-testid="what-if"
      className="mb-4 flex flex-col gap-4 lg:grid lg:grid-cols-[360px_minmax(0,1fr)]"
    >
      <WhatIfRules
        className="order-2 lg:order-none"
        rules={rules}
        onChange={change}
        amounts={amounts}
        suggestions={suggestions}
        options={options}
        tradeCount={book.rows.length}
        onUseRule={onUseRule}
      />
      {/* On a phone this box is not there, so the rules sit between its two parts. */}
      <div className="contents lg:block lg:min-w-0 lg:space-y-4">
        <WhatIfHeadline result={result} onClear={() => change(emptyWhatIfRules())} className="sticky top-0 z-20 order-1" />
        <WhatIfDetails result={result} className="order-3" />
      </div>
    </section>
  );
}
