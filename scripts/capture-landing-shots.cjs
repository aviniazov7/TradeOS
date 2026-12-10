// Captures the landing page screenshots into public/landing/ from the dev
// harness in scripts/landing-shots/ (real app screens, public demo book).
// Needs Playwright with Chromium and Python Pillow.
//
//   npx vite --port 5179 --strictPort &
//   node scripts/capture-landing-shots.cjs
//   SHOTS_THEME=light node scripts/capture-landing-shots.cjs   # -> NAME-light.webp
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdirSync, rmSync } = require('node:fs');
const path = require('node:path');

const BASE = process.env.SHOTS_URL || 'http://localhost:5179/scripts/landing-shots/index.html';
const OUT = path.join(__dirname, '..', 'public', 'landing');
const TMP = path.join(OUT, '.tmp');

// name, view, viewport width, height, optional clip selector
const SHOTS = [
  ['stats-desktop', 'stats', 1440, 900],
  ['journal-desktop', 'journal', 1440, 900],
  ['calendar-desktop', 'calendar', 1440, 900],
  ['login-phone', 'login', 390, 844],
  ['stats-phone', 'stats', 390, 844],
  ['journal-phone', 'journal', 390, 844],
];

// SHOTS_ONLY=journal-phone,stats-phone captures just those names.
const ONLY = (process.env.SHOTS_ONLY || '').split(',').filter(Boolean);
// SHOTS_THEME=light captures the day-mode set as NAME-light.webp.
const LIGHT = process.env.SHOTS_THEME === 'light';

(async () => {
  mkdirSync(TMP, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, view, width, height] of SHOTS.filter(([n]) => !ONLY.length || ONLY.includes(n))) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await page.goto(`${BASE}?view=${view}${LIGHT ? '&theme=light' : ''}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    const png = path.join(TMP, `${name}.png`);
    await page.screenshot({ path: png });
    await page.close();
    // WebP keeps each shot small enough for the landing page.
    execFileSync('python3', ['-c', [
      'import sys; from PIL import Image',
      'im = Image.open(sys.argv[1]).convert("RGB")',
      'im.save(sys.argv[2], "WEBP", quality=82, method=6)',
    ].join('\n'), png, path.join(OUT, `${name}${LIGHT ? '-light' : ''}.webp`)]);
    console.log('saved', name, LIGHT ? '(light)' : '');
  }
  await browser.close();
  rmSync(TMP, { recursive: true, force: true });
})();
