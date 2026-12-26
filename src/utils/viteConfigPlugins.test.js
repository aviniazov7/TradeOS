import { describe, it, expect, vi, afterEach } from 'vitest';

// vite.config.js leaves the Cloudflare Workers plugin out while Vitest runs:
// with it, Vitest 5 fails at startup ("depsOptimizer is required in dev
// mode"). Builds and the dev server must still get the plugin.
function pluginNames(config) {
  return config.plugins.flat(Infinity).filter(Boolean).map((p) => p.name);
}

// Only the Cloudflare plugin may come and go. The rest load in every run.
function expectAppPlugins(names) {
  expect(names).toContainEqual(expect.stringMatching(/^vite:react/));
  expect(names).toContainEqual(expect.stringMatching(/^@tailwindcss\/vite/));
}

async function loadConfig() {
  vi.resetModules();
  return (await import('../../vite.config.js')).default;
}

describe('vite.config.js plugins', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('skips the Cloudflare plugin under Vitest', async () => {
    vi.stubEnv('VITEST', 'true');
    const names = pluginNames(await loadConfig());
    expect(names.some((n) => n.startsWith('vite-plugin-cloudflare'))).toBe(false);
    expectAppPlugins(names);
  });

  it('keeps the Cloudflare plugin for builds and the dev server', async () => {
    vi.stubEnv('VITEST', undefined);
    const names = pluginNames(await loadConfig());
    expect(names).toContain('vite-plugin-cloudflare');
    expectAppPlugins(names);
  });

  it('still points cloudflare:workers at the test stub', async () => {
    const config = await loadConfig();
    expect(config.test.alias['cloudflare:workers']).toMatch(/worker\/cloudflareWorkersStub\.js$/);
  });
});
