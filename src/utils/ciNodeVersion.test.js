import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Every workflow that sets up Node must use a version the locked toolchain
// accepts. wrangler 4.171 refuses to start on Node 20, and the staging deploy
// failed that way after the lockfile moved (#792).
const dir = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));
const workflows = readdirSync(dir).filter((name) => name.endsWith('.yml'));
const lock = JSON.parse(readFileSync(fileURLToPath(new URL('../../package-lock.json', import.meta.url)), 'utf8'));

// Lowest Node major allowed by an engines range such as ">=22.12.0" or
// "^20.19.0 || >=22.12.0". Only the ">=" lower bounds matter here.
function minMajor(range) {
  const bounds = [...String(range).matchAll(/>=\s*(\d+)/g)].map((m) => Number(m[1]));
  return bounds.length ? Math.min(...bounds) : 0;
}

function nodeVersions(text) {
  return [...text.matchAll(/node-version:\s*['"]?(\d+)/g)].map((m) => Number(m[1]));
}

describe('CI Node version', () => {
  it('reads the minimum major from an engines range', () => {
    expect(minMajor('>=22.12.0')).toBe(22);
    expect(minMajor('^20.19.0 || >=22.12.0')).toBe(22);
    expect(minMajor(undefined)).toBe(0);
  });

  it('finds workflows that set up Node', () => {
    const withNode = workflows.filter((name) => nodeVersions(readFileSync(dir + name, 'utf8')).length > 0);
    expect(withNode).toEqual(expect.arrayContaining([
      'deploy.yml', 'deploy-dev.yml', 'preview-hosting.yml', 'scan-exchange-keys.yml', 'test.yml',
    ]));
  });

  for (const name of workflows) {
    it(`${name} runs on Node 22`, () => {
      for (const version of nodeVersions(readFileSync(dir + name, 'utf8'))) {
        expect(version, `${name} sets node-version ${version}`).toBe(22);
      }
    });
  }

  it('Node 22 satisfies the wrangler engines requirement in the lockfile', () => {
    const wrangler = lock.packages['node_modules/wrangler'];
    expect(wrangler).toBeDefined();
    expect(minMajor(wrangler.engines?.node)).toBeLessThanOrEqual(22);
  });
});
