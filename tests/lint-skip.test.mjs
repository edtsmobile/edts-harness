// hk-017: the generated verify.sh skips lint when nothing lint-relevant changed.
// A wrong skip reports PASS on unlinted code, so most of these pin when it must
// NOT skip. They run the real generated script and count real lint runs.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir, rename, readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const CREATE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../skills/edts-harness/scripts/create.mjs'
);

// Each lint run appends a line to lint.log; LINT_FAIL makes it fail.
const FAKE_LINT = 'echo run >> lint.log && test -z "$LINT_FAIL"';
const NODE_FILES = {
  'package.json': JSON.stringify({ name: 'fixture', scripts: { lint: FAKE_LINT } }),
  'src/a.js': 'export const a = 1;\n',
  '.eslintrc.json': '{}\n'
};

async function withRepo(files, fn, { git = true } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-lint-'));
  const write = async (rel, text, opts) => {
    await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await writeFile(path.join(dir, rel), text, opts);
  };
  const runGit = async (...args) => (await exec('git', args, { cwd: dir })).stdout;
  try {
    for (const [rel, text] of Object.entries(files)) {
      await write(rel, text, rel === 'gradlew' ? { mode: 0o755 } : undefined);
    }
    if (git) {
      await runGit('init', '-q');
      await runGit('config', 'user.name', 'Test User');
    }
    await exec('node', [CREATE, '--target', dir]);
    if (git) await runGit('add', '-A');

    const lint = async (env = {}, mode = 'lint') => {
      const opts = { cwd: dir, env: { ...process.env, LINT_FAIL: '', ...env } };
      // execFile rejects on a non-zero exit; the error carries code and output.
      const r = await exec('./verify.sh', [mode], opts).catch((e) => e);
      return { status: r.code ?? 0, out: `${r.stdout}${r.stderr}` };
    };
    const runs = async () =>
      existsSync(path.join(dir, 'lint.log'))
        ? (await readFile(path.join(dir, 'lint.log'), 'utf8')).trim().split('\n').length
        : 0;
    // Runs lint, asserts it passed, and asserts whether it really executed.
    const expectLint = async (shouldRun, why) => {
      const before = await runs();
      const r = await lint();
      assert.equal(r.status, 0, `${why}: ${r.out}`);
      assert.match(r.out, /HARNESS_VERIFY: PASS \(lint\)/, why);
      assert.equal((await runs()) - before, shouldRun ? 1 : 0, why);
      if (!shouldRun) assert.match(r.out, /skipping/i, 'a skip must be visible');
    };
    await fn({ dir, write, runGit, lint, runs, expectLint });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Each test owns its temp repo, so they are safe to run side by side.
describe('conditional lint', { concurrency: 4 }, () => {
  test('lint: first run executes, an unchanged second run skips', () =>
    withRepo(NODE_FILES, async ({ expectLint }) => {
      await expectLint(true, 'first run');
      await expectLint(false, 'nothing changed');
    }));

  test('lint: edits, new files, renames and deletions all re-run it', () =>
    withRepo(NODE_FILES, async ({ dir, write, expectLint }) => {
      await expectLint(true, 'first run');
      await write('src/a.js', 'export const a = 2;\n');
      await expectLint(true, 'edited tracked file');
      await write('src/deep/b.ts', 'export const b = 1;\n');
      await expectLint(true, 'new untracked file');
      await rename(path.join(dir, 'src/deep/b.ts'), path.join(dir, 'src/deep/c.ts'));
      await expectLint(true, 'renamed file, same content');
      await rm(path.join(dir, 'src/a.js'));
      await expectLint(true, 'deleted tracked file');
      await expectLint(false, 'still skips while a deletion is unstaged');
    }));

  test('lint: config, manifest and verify.sh changes re-run it', () =>
    withRepo(NODE_FILES, async ({ dir, write, expectLint }) => {
      await expectLint(true, 'first run');
      await write('.eslintrc.json', '{"rules":{}}\n');
      await expectLint(true, 'eslint config edited');
      await write('eslint.config.mjs', 'export default [];\n');
      await expectLint(true, 'flat config added');
      await write('.eslintignore', 'dist\n');
      await expectLint(true, 'ignore file added');
      await write('package.json', NODE_FILES['package.json'] + '\n');
      await expectLint(true, 'package.json edited');
      const script = await readFile(path.join(dir, 'verify.sh'), 'utf8');
      await writeFile(path.join(dir, 'verify.sh'), script + '\n# edited\n');
      await expectLint(true, 'verify.sh edited');
    }));

  test('lint: docs edits and staging do not re-run it', () =>
    withRepo(NODE_FILES, async ({ write, runGit, expectLint }) => {
      await write('src/z.js', 'export const z = 1;\n');
      await expectLint(true, 'first run');
      await write('README.md', '# docs\n');
      await expectLint(false, 'docs only');
      await runGit('add', '-A');
      await expectLint(false, 'staging changes no content');
    }));

  test('lint: a failing run is never remembered as a pass', () =>
    withRepo(NODE_FILES, async ({ lint, runs, expectLint }) => {
      for (let i = 1; i <= 2; i++) {
        const r = await lint({ LINT_FAIL: '1' });
        assert.equal(r.status, 1);
        assert.match(r.out, /HARNESS_VERIFY: FAIL \(lint\)/);
        assert.equal(await runs(), i, 'must run again after a failure');
      }
      await expectLint(true, 'passes once fixed');
      await expectLint(false, 'only then skips');
    }));

  test('lint: awkward filenames do not break the fingerprint', () =>
    withRepo(
      { ...NODE_FILES, "src/it's here.js": 'export const q = 1;\n' },
      async ({ write, expectLint }) => {
        await expectLint(true, 'first run');
        await expectLint(false, 'unchanged');
        await write("src/it's here.js", 'export const q = 2;\n');
        await expectLint(true, 'edited');
      }
    ));

  test('lint: outside a git repo it always runs', () =>
    withRepo(
      NODE_FILES,
      async ({ expectLint }) => {
        await expectLint(true, 'first run');
        await expectLint(true, 'no git, so no basis for skipping');
      },
      { git: false }
    ));

  test('lint: running it leaves the working tree clean', () =>
    withRepo(NODE_FILES, async ({ runGit, expectLint }) => {
      await expectLint(true, 'first run');
      const untracked = (await runGit('ls-files', '--others')).trim();
      assert.equal(untracked, 'lint.log', 'no marker file for the user to commit by accident');
    }));

  test('lint: a project with no lint script never claims a previous lint run', () =>
    withRepo(
      { ...NODE_FILES, 'package.json': '{"name":"fixture"}' },
      async ({ lint }) => {
        for (let i = 0; i < 2; i++) {
          const r = await lint();
          assert.equal(r.status, 0, r.out);
          assert.match(r.out, /No lint script/);
        }
      }
    ));

  test('lint: skipping covers lint only — build and test always run', () =>
    withRepo(
      {
        ...NODE_FILES,
        'package.json': JSON.stringify({
          name: 'fixture',
          scripts: { lint: FAKE_LINT, build: 'echo b >> other.log', test: 'echo t >> other.log' }
        })
      },
      async ({ dir, lint, runs }) => {
        for (let i = 0; i < 2; i++) assert.equal((await lint({}, 'all')).status, 0);
        assert.equal(await runs(), 1, 'lint skipped the second time');
        const other = await readFile(path.join(dir, 'other.log'), 'utf8');
        assert.equal(other, 'b\nt\nb\nt\n');
      }
    ));

  test('lint: android re-runs on kotlin and gradle changes, skips otherwise', () =>
    withRepo(
      {
        gradlew: `#!/bin/sh\n${FAKE_LINT}\n`,
        'settings.gradle.kts': '\n',
        'app/build.gradle.kts': '\n',
        'gradle/libs.versions.toml': '\n',
        'app/src/Main.kt': 'fun main() {}\n'
      },
      async ({ write, expectLint }) => {
        await expectLint(true, 'first run');
        await expectLint(false, 'unchanged');
        await write('app/src/Main.kt', 'fun main() { }\n');
        await expectLint(true, 'kotlin edited');
        await write('app/build.gradle.kts', '// lint {}\n');
        await expectLint(true, 'lint options live in the build script');
        await write('gradle/libs.versions.toml', '# bump\n');
        await expectLint(true, 'version catalog edited');
      }
    ));
});
