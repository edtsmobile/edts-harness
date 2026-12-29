// hk-018: the "state file is behind" warning fired after every merged PR (the
// merge commit is always newest) and whenever a teammate committed. Runs the real
// audit against real git histories, because the bug was in reading the history.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const AUDIT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../skills/edts-harness/scripts/audit.mjs'
);

async function withRepo(fn, { git = true } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-fresh-'));
  // Every git call is a minute after the last, so ordering never depends on speed.
  let minute = 0;
  const run = (name, ...args) => {
    const date = new Date(Date.UTC(2026, 0, 1, 0, minute++)).toISOString();
    return exec('git', ['-c', `user.name=${name}`, '-c', 'user.email=t@example.com', ...args], {
      cwd: dir,
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }
    });
  };
  const commit = async (name, ...files) => {
    for (const f of files) {
      await mkdir(path.dirname(path.join(dir, f)), { recursive: true });
      await writeFile(path.join(dir, f), `change ${minute}\n`);
    }
    await run(name, 'add', '-A');
    await run(name, 'commit', '-qm', `edit ${files.join(' ')}`);
  };
  // Returns the names of state files reported stale.
  const stale = async () => {
    const { stdout } = await exec('node', [AUDIT, '--target', dir, '--json', '--min-score', '0']);
    const check = JSON.parse(stdout)
      .categories.find((c) => c.id === 'drift')
      .checks.find((c) => /^State files .*commit/i.test(c.label));
    assert.ok(check, 'the freshness check must exist');
    return check.pass ? [] : check.detail.match(/[\w-]+\.md/g);
  };
  try {
    if (git) await run('Ana Putri', 'init', '-q', '-b', 'main');
    await fn({ dir, run, commit, stale });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const ANA = 'state/ana-putri.md';
const BUDI = 'state/budi.md';

describe('state freshness', { concurrency: 4 }, () => {
  test('freshness: a merge commit does not make a state file stale', () =>
    withRepo(async ({ run, commit, stale }) => {
      await commit('Ana Putri', 'a.js', ANA);
      await run('Ana Putri', 'switch', '-qc', 'topic');
      await commit('Ana Putri', 'b.js', ANA);
      await run('Ana Putri', 'switch', '-q', 'main');
      await run('Ana Putri', 'merge', '-q', '--no-ff', '-m', 'Merge PR', 'topic');
      assert.deepEqual(await stale(), []);
    }));

  test("freshness: a teammate's commit does not make a state file stale", () =>
    withRepo(async ({ commit, stale }) => {
      await commit('Ana Putri', 'a.js', ANA);
      await commit('Budi', 'b.js', BUDI);
      assert.deepEqual(await stale(), []);
    }));

  test('freshness: own work after the state file is still flagged, for that person only', () =>
    withRepo(async ({ commit, stale }) => {
      await commit('Ana Putri', ANA);
      await commit('Budi', BUDI);
      await commit('Ana Putri', 'a.js');
      await commit('Budi', 'b.js', BUDI);
      assert.deepEqual(await stale(), ['ana-putri.md']);
    }));

  test('freshness: own work that arrived through a merge is still flagged', () =>
    withRepo(async ({ run, commit, stale }) => {
      await commit('Ana Putri', ANA);
      await run('Ana Putri', 'switch', '-qc', 'topic');
      await commit('Ana Putri', 'a.js');
      await run('Ana Putri', 'switch', '-q', 'main');
      await run('Budi', 'merge', '-q', '--no-ff', '-m', 'Merge PR', 'topic');
      assert.deepEqual(await stale(), ['ana-putri.md']);
    }));

  test('freshness: older own work merged in later is not flagged', () =>
    withRepo(async ({ run, commit, stale }) => {
      await commit('Ana Putri', ANA);
      await run('Ana Putri', 'switch', '-qc', 'topic');
      await commit('Ana Putri', 'a.js');
      await run('Ana Putri', 'switch', '-q', 'main');
      await commit('Ana Putri', ANA);
      await run('Ana Putri', 'merge', '-q', '--no-ff', '-m', 'Merge PR', 'topic');
      assert.deepEqual(await stale(), []);
    }));

  test('freshness: an uncommitted state file or a non-git folder is not flagged', async () => {
    await withRepo(async ({ dir, commit, stale }) => {
      await commit('Ana Putri', 'a.js');
      await mkdir(path.join(dir, 'state'));
      await writeFile(path.join(dir, ANA), 'new\n');
      assert.deepEqual(await stale(), []);
    });
    await withRepo(
      async ({ dir, stale }) => {
        await mkdir(path.join(dir, 'state'));
        await writeFile(path.join(dir, ANA), 'new\n');
        assert.deepEqual(await stale(), []);
      },
      { git: false }
    );
  });
});
