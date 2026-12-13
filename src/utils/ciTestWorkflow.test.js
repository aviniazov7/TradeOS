import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (name) => readFileSync(fileURLToPath(new URL(`../../.github/workflows/${name}`, import.meta.url)), 'utf8');
const testWf = read('test.yml');
const deploy = read('deploy.yml');

function onBlock(text) {
  return text.slice(text.indexOf('\non:'), text.indexOf('\nconcurrency:'));
}

// The `run:` script of one named step (up to the next step or section).
function stepScript(text, name) {
  const start = text.indexOf(`- name: ${name}`);
  expect(start).toBeGreaterThan(-1);
  const rest = text.slice(start + 1);
  const next = rest.search(/\n\s{6}- (name|uses|run):|\n\s{6}# ─/);
  return next === -1 ? rest : rest.slice(0, next);
}

describe('test workflow', () => {
  it('runs on pull requests into dev and main and on pushes to dev', () => {
    const on = onBlock(testWf);
    expect(on).toMatch(/pull_request:\s*\n\s*branches:\s*\[dev,\s*main\]/);
    expect(on).toMatch(/push:\s*\n\s*branches:\s*\[dev\]/);
  });

  it('installs and runs the unit tests on Node 22', () => {
    expect(testWf).toMatch(/node-version: 22\b/);
    expect(testWf).toMatch(/- run: npm ci/);
    expect(testWf).toMatch(/run: npm test\b/);
  });

  it('runs the linter after install and before the unit tests', () => {
    expect(testWf).toMatch(/- name: Lint\s*\n\s*run: npm run lint\b/);
    expect(testWf.indexOf('run: npm run lint')).toBeGreaterThan(testWf.indexOf('- run: npm ci'));
    expect(testWf.indexOf('run: npm run lint')).toBeLessThan(testWf.indexOf('run: npm test'));
    // Warnings stay advisory: no --max-warnings on the lint step.
    expect(testWf).not.toMatch(/max-warnings/);
  });

  it('needs no secrets, only reads the repo, and deploys nothing', () => {
    expect(testWf).not.toMatch(/secrets\./);
    expect(testWf).toMatch(/permissions:\s*\n\s*contents: read/);
    expect(testWf).not.toMatch(/firebase-tools|wrangler|hosting:channel|deploy --/);
  });
});

describe('preview channel deploy in deploy.yml', () => {
  const script = stepScript(deploy, 'Deploy Hosting (preview channel)');

  it('fails the step when the firebase command fails behind tee', () => {
    expect(script).toMatch(/set -o pipefail/);
    expect(script.indexOf('set -o pipefail')).toBeLessThan(script.indexOf('hosting:channel:deploy'));
  });

  it('fails the step when no preview URL was printed', () => {
    expect(script).toMatch(/if \[ -z "\$URL" \]; then[\s\S]*?exit 1[\s\S]*?fi/);
    expect(script).toMatch(/channel quota reached/);
  });
});
