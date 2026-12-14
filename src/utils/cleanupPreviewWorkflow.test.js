import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const read = (f) => readFileSync(fileURLToPath(new URL(`../../.github/workflows/${f}`, import.meta.url)), 'utf8');
const cleanup = read('cleanup-preview.yml');
const deploy = read('deploy.yml');

function onBlock(text) {
  return text.slice(text.indexOf('\non:'), text.indexOf('\npermissions:'));
}

// The `run: |` body of the named step, de-indented.
function stepScript(text, stepName) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.includes(`- name: ${stepName}`));
  const runAt = lines.findIndex((l, i) => i > at && /^\s+run: \|$/.test(l));
  const body = [];
  for (let i = runAt + 1; i < lines.length; i += 1) {
    if (lines[i].trim() && !/^ {10}/.test(lines[i])) break;
    body.push(lines[i].slice(10));
  }
  return body.join('\n');
}

// Run the delete step with a fake npx that records each call.
function runDelete({ pr, ref }) {
  const dir = mkdtempSync(join(tmpdir(), 'cleanup-preview-'));
  try {
    const log = join(dir, 'calls.log');
    // firebase-tools exits with "could not locate firebase.json" when the
    // working directory has none, so the fake fails the same way.
    writeFileSync(
      join(dir, 'npx'),
      `#!/bin/sh\n[ -f firebase.json ] || { echo "no firebase.json" >&2; exit 1; }\necho "$@" >> "${log}"\n`,
    );
    chmodSync(join(dir, 'npx'), 0o755);
    execFileSync('bash', ['-e', '-c', stepScript(cleanup, "Delete this PR's preview channels")], {
      env: { PATH: `${dir}:${process.env.PATH}`, PR_NUMBER: String(pr), HEAD_REF: ref },
      // Like the CI job, which has no checkout: no firebase.json here.
      cwd: dir,
      stdio: 'pipe',
    });
    let calls = '';
    try { calls = readFileSync(log, 'utf8'); } catch { /* no calls */ }
    return calls.trim().split('\n').filter(Boolean);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('preview channel cleanup workflow', () => {
  it('runs when a same-repo pull request into dev or main closes', () => {
    const on = onBlock(cleanup);
    expect(on).toMatch(/pull_request:\s*\n\s*types:\s*\[closed\]/);
    expect(on).toMatch(/branches:\s*\[dev,\s*main\]/);
    expect(on).not.toContain('push:');
    expect(cleanup).toMatch(/github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
    expect(cleanup).toMatch(/permissions:\s*\n\s*contents:\s*read/);
  });

  it('deletes the PR channel and the branch channel on site tradeoslive', () => {
    const calls = runDelete({ pr: 808, ref: 'fix/home-connections-compact' });
    expect(calls).toEqual([
      'firebase-tools hosting:channel:delete pr-808 --site tradeoslive --project tradeos-91a58 --force --non-interactive',
      'firebase-tools hosting:channel:delete fix-home-connections-compact --site tradeoslive --project tradeos-91a58 --force --non-interactive',
    ].map((c) => `--yes ${c}`));
  });

  it('names the branch channel exactly like deploy.yml (slashes to dashes, 30 chars)', () => {
    expect(deploy).toContain("tr '/' '-' | tr -cd '[:alnum:]-' | cut -c1-30");
    expect(cleanup).toContain("tr '/' '-' | tr -cd '[:alnum:]-' | cut -c1-30");
    const calls = runDelete({ pr: 9, ref: 'feature/a-very-long-branch-name-that-goes-on' });
    expect(calls[1]).toContain('hosting:channel:delete feature-a-very-long-branch-nam ');
  });

  it('runs firebase-tools from a folder with a firebase.json, since the job has no checkout', () => {
    expect(cleanup).not.toContain('actions/checkout');
    expect(cleanup).toContain(`echo '{}' > "$WORK/firebase.json"`);
    expect(runDelete({ pr: 12, ref: 'fix/y' })).toHaveLength(2);
  });

  it('never deletes the live or dev channel', () => {
    for (const ref of ['dev', 'live']) {
      const calls = runDelete({ pr: 10, ref });
      expect(calls).toHaveLength(1);
      expect(calls[0]).toContain('hosting:channel:delete pr-10 ');
    }
  });

  it('keeps going when a channel does not exist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cleanup-preview-'));
    try {
      writeFileSync(join(dir, 'npx'), '#!/bin/sh\nexit 1\n');
      chmodSync(join(dir, 'npx'), 0o755);
      expect(() => execFileSync('bash', ['-e', '-c', stepScript(cleanup, "Delete this PR's preview channels")], {
        env: { PATH: `${dir}:${process.env.PATH}`, PR_NUMBER: '11', HEAD_REF: 'fix/x' },
        stdio: 'pipe',
      })).not.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('only deletes preview channels: no deploys, Workers, rules or secrets output', () => {
    expect(cleanup).not.toMatch(/firebase-tools deploy|hosting:channel:deploy|wrangler|firestore:rules|CLOUDFLARE_/);
    expect(cleanup).toMatch(/rm -f "\$RUNNER_TEMP\/firebase-sa\.json"/);
  });
});
