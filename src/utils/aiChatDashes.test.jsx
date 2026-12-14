// @vitest-environment jsdom
// jsdom, not happy-dom: DOMPurify under happy-dom drops the first node.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatAIText, hideInternalFieldNames } from './aiChatHelpers';
import { wrapLtrRuns } from './bidiNumbers';
import { isBareNumericText, parseSignedNumber, presentNumericCell } from './signedNumbers';
import workerSource from '../../worker/index.js?raw';

function html(text) {
  return renderToStaticMarkup(<div>{formatAIText(text)}</div>);
}

const mark = (t) => wrapLtrRuns(t, (r) => `[${r}]`);

// Models sometimes write a negative number with an en dash or another
// minus-like character. Those must be isolated like "-", or RTL paints
// "–29.75" as "29.75–".
const DASHES = {
  'en dash': '–',
  hyphen: '‐',
  'non-breaking hyphen': '‑',
  'figure dash': '‒',
  'unicode minus': '−',
  'small hyphen-minus': '﹣',
  'full-width hyphen-minus': '－',
};

describe('minus signs other than "-"', () => {
  for (const [name, d] of Object.entries(DASHES)) {
    it(`treats a leading ${name} as a minus`, () => {
      expect(parseSignedNumber(`${d}29.75`)).toBe(-29.75);
      expect(isBareNumericText(`${d}29.75`)).toBe(true);
      expect(mark(`הפסד של ${d}29.75 היום`)).toBe(`הפסד של [${d}29.75] היום`);
      expect(mark(`(${d}403 USD) התרחש`)).toBe(`([${d}403 USD]) התרחש`);
    });
  }

  it('moves a trailing en dash to the front', () => {
    expect(mark('הפסד 29.75– היום')).toBe('הפסד [-29.75] היום');
  });

  it('still leaves a Hebrew prefix hyphen and an en-dash range alone', () => {
    expect(mark('ב-200 דולר')).toBe('ב-200 דולר');
    expect(mark('אזור 0.74–0.75$ חשוב')).toBe('אזור [0.74–0.75$] חשוב');
  });

  it('does not treat an em dash as a minus', () => {
    expect(parseSignedNumber('—29.75')).toBeNull();
  });

  it('formats an en-dash P&L cell as signed currency in red', () => {
    expect(presentNumericCell('–29.75', 'pnl')).toEqual({
      text: '-$29.75', tone: 'loss', numeric: true, kind: 'pnl',
    });
  });

  it('renders an en-dash P&L table cell isolated and red', () => {
    const out = html('| נכס | PnL |\n|---|---|\n| ZEC | –29.75 |\n| LTC | +62.25 |');
    expect(out).toMatch(/<td dir="ltr"[^>]*text-loss[^>]*>-\$29\.75<\/td>/);
    expect(out).toMatch(/<td dir="ltr"[^>]*text-profit[^>]*>\+\$62\.25<\/td>/);
  });

  it('isolates a bold en-dash number in a text column', () => {
    const out = html('| נכס | הערה |\n|---|---|\n| ZEC | **–29.75** הפסד |');
    expect(out).toContain('<strong><span dir="ltr" class="num-ltr">–29.75</span></strong>');
  });
});

describe('TradeAI chat details', () => {
  it('renders "> note" as a note box without a literal ">"', () => {
    const out = html('> **הערה:** המידע מבוסס על היומן');
    expect(out).not.toContain('&gt;');
    expect(out).toContain('<strong>הערה:</strong>');
    expect(out).toContain('border-r-2');
  });

  it('keeps a lone ">" line as a line break', () => {
    expect(html('>')).toBe('<div><br/></div>');
  });

  it('keeps day-month-year date cells in one LTR piece', () => {
    const out = html('| תאריך | נכס |\n|---|---|\n| 31-07-2026 | LTC |\n| 06/07/2026 | ZEC |');
    expect(out).toMatch(/<td dir="ltr"[^>]*>31-07-2026<\/td>/);
    expect(out).toMatch(/<td dir="ltr"[^>]*>06\/07\/2026<\/td>/);
  });

  it('replaces internal field names with plain Hebrew', () => {
    expect(hideInternalFieldNames('המידע מבוסס על רשימת `recentTrades` שהצגת'))
      .toBe('המידע מבוסס על רשימת העסקאות ביומן שלך שהצגת');
    expect(hideInternalFieldNames('closedTotal ו-recentQuery'))
      .toBe('מספר העסקאות הסגורות ו-הסינון שביקשת');
    const out = html('המידע מבוסס על `recentTrades`');
    expect(out).not.toContain('recentTrades');
    expect(out).not.toContain('<code');
  });
});

describe('TradeAI prompt rules', () => {
  it('tells the model to use a plain minus and not to name internal fields', () => {
    const src = workerSource;
    expect(src).toContain('למינוס השתמש רק בתו - הרגיל');
    expect(src).toContain('אל תכתוב שמות שדות או מבנים פנימיים');
  });
});
