import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const TITLE = 'TradeOS, ניתוח ביצועי מסחר';
const DESCRIPTION = 'יומן מסחר בעברית לקריפטו, פורקס, זהב ומדדים. רואה לפי נכס, אסטרטגיה וסשן מה באמת עובד.';

const html = read('index.html');
const tag = (name) => html.match(new RegExp(`(?:property|name)="${name}" content="([^"]*)"`))?.[1];

// What WhatsApp, Telegram and X show for a link to the site. Their crawlers do
// not run the app, so the text has to be in index.html itself.
describe('link preview', () => {
  it('has one title and one description', () => {
    expect(tag('og:title')).toBe(TITLE);
    expect(tag('twitter:title')).toBe(TITLE);
    expect(tag('og:description')).toBe(DESCRIPTION);
    expect(tag('twitter:description')).toBe(DESCRIPTION);
  });

  it('is what the share button in the profile sends', () => {
    expect(read('src/components/profile/ProfilePage.jsx')).toContain(`text: '${TITLE}'`);
  });

  // Messengers keep the picture by its address. The ?v= is the start of the
  // file's SHA-256, so a new picture fails here until its address is new too.
  it('gives a new picture a new address', () => {
    const png = readFileSync(join(ROOT, 'public/og-image.png'));
    const version = createHash('sha256').update(png).digest('hex').slice(0, 8);
    const file = `/og-image.png?v=${version}`;
    expect(tag('og:image')).toBe(`https://tradeoslive.web.app${file}`);
    expect(tag('twitter:image')).toBe(`https://tradeoslive.web.app${file}`);
    // The link preview of a coupon uses the same picture.
    expect(read('worker/index.js')).toContain(`\${APP_URL}${file}\``);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)].map(String))
      .toEqual([tag('og:image:width'), tag('og:image:height')]);
  });
});
