// What a trade cost besides its price: commission and swap.
//
// `fees` on a trade is the whole cost. It is never negative (firestore.rules
// checks it) and every total on the site reads it. `commission` and `swap` are
// optional and say what it is made of. Both are costs: a positive number was
// charged, a negative one was paid to the trader. When the trader was paid
// more than charged, `fees` is 0 and only the two parts hold the credit.

const SAME = 1e-6;

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

// Float noise only (0.1 + 0.2 is 0.30000000000000004). `|| 0` turns -0 into 0.
const clean = (v) => Number(v.toFixed(8)) || 0;

/** The three cost fields of a trade document, from its commission and swap. */
export function costFields(commission, swap) {
  return {
    commission: clean(commission),
    swap: clean(swap),
    fees: Math.max(0, clean(commission + swap)),
  };
}

/**
 * The costs of a stored trade. Net P&L = gross P&L - total.
 *
 * The parts count only while they add up to `fees`. A write that knew nothing
 * but the total (an exchange sync, an API call, an older app version) makes
 * them stale, and then the total is what is true. `split` says whether the
 * trade knows its commission and swap apart.
 */
export function tradeCosts(trade) {
  const fees = Number(trade?.fees) || 0;
  if (isNumber(trade?.commission) || isNumber(trade?.swap)) {
    const commission = isNumber(trade.commission) ? trade.commission : 0;
    const swap = isNumber(trade.swap) ? trade.swap : 0;
    const total = commission + swap;
    if (Math.abs(Math.max(0, total) - fees) < SAME) return { commission, swap, total, split: true };
  }
  return { commission: fees, swap: 0, total: fees, split: false };
}

/**
 * Commission and swap of all the trades together, in dollars. Below zero means
 * the trader was paid more than charged. A cost in yen is not dollars (see safePnl).
 */
export function sumTradeCosts(trades) {
  return trades
    .filter((t) => !t.contract?.currency || t.contract.currency === 'USD')
    .reduce((sum, t) => sum + tradeCosts(t).total, 0);
}

/** A number typed as a cost. Brokers print a charge with a minus. */
const typedCost = (v) => Math.abs(parseFloat(v)) || 0;

/** A typed number, or null while the field is empty or not a number yet. */
export function typedNumber(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * The costs of the trade form.
 *
 * A net P&L copied from the broker (`brokerNet`) wins over the commission: the
 * commission is then what is missing between the gross P&L and that net, after
 * the swap. Without a gross P&L (no exit yet) there is nothing to compare with.
 *
 * @param {object}      input
 * @param {string}      input.commission        the typed commission
 * @param {number|null} input.presetCommission  from the journal's preset, in place of the typed one
 * @param {string}      input.swap              the typed swap
 * @param {boolean}     input.swapCredit        the swap was paid to the trader
 * @param {string}      input.brokerNet         the net P&L typed from the broker
 * @param {number|null} input.gross             P&L from the prices, null without an exit
 */
export function formCosts({
  commission = '', presetCommission = null, swap = '', swapCredit = false, brokerNet = '', gross = null,
}) {
  const swapCost = swapCredit ? -typedCost(swap) : typedCost(swap);
  const net = typedNumber(brokerNet);
  const fromNet = net != null && gross != null;
  const paid = fromNet ? gross - swapCost - net : (presetCommission ?? typedCost(commission));
  const fields = costFields(paid, swapCost);
  return { ...fields, total: clean(fields.commission + fields.swap), fromNet, brokerNet: fromNet ? net : null };
}

/**
 * The cost fields the form writes. A trade from before commission and swap
 * were kept apart, that still has nothing but a total, keeps the shape it had.
 */
export function costsToSave(costs, previous = null) {
  const { fees, commission, swap, fromNet, brokerNet } = costs;
  const keepsParts = !previous || isNumber(previous.commission) || isNumber(previous.swap)
    || swap !== 0 || commission < 0;
  return {
    fees,
    ...(keepsParts ? { commission, swap } : {}),
    ...(fromNet ? { brokerNet } : previous?.brokerNet != null ? { brokerNet: null } : {}),
  };
}

// A form field shows 0 as empty, and no float noise (an exchange can sum to 5.07900000003).
const inputText = (n) => (n ? String(Number(n.toPrecision(10))) : '');

/**
 * The cost inputs of the form for a trade that is opened again.
 *
 * A net typed from the broker comes back only while it is still the net of the
 * trade. A commission below zero has no place in the commission field, which
 * reads a minus as a charge, so such a trade opens with its net as well.
 */
export function costInputs(trade) {
  const { commission, swap } = tradeCosts(trade);
  const net = Number(trade?.netPnl);
  const typed = isNumber(trade?.brokerNet) && Math.abs(trade.brokerNet - net) < SAME;
  return {
    commission: inputText(Math.max(0, commission)),
    swap: inputText(Math.abs(swap)),
    swapCredit: swap < 0,
    brokerNet: typed ? String(trade.brokerNet) : commission < 0 && Number.isFinite(net) ? String(net) : '',
  };
}
