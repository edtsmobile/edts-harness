// One test per bug found in the wild. Each names the bug it pins.
// If one of these fails, a fix that was already shipped has been undone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { runProbes, slugifyUser } from '../skills/edts-harness/scripts/lib/probe.mjs';
import { runChecks } from '../skills/edts-harness/scripts/lib/checks.mjs';
import { detectLegacy } from '../skills/edts-harness/scripts/lib/legacy.mjs';
import iosProfile from '../skills/edts-harness/profiles/ios-xcode.mjs';
import {
  detectKnowledgeGraphs,
  buildKnowledgeGraphsSection
} from '../skills/edts-harness/scripts/lib/knowledge-graphs.mjs';

const SCRIPTS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'skills',
  'edts-harness',
  'scripts'
);

function featuresFixture(rows, detail = '') {
  return `# Features

## Epic · Test

**PRD:** x · **Prefix:** \`t-\`
**Started:** 2026-01-01 · **Started by:** tester

| ID | Feature | Status | By | Depends on | Evidence |
|----|---------|:------:|----|------------|----------|
${rows}

${detail}
`;
}

// `...over` must not clobber the whole files object — spreading it wholesale
// dropped stateFiles and crashed the checks. Merge files separately.
const baseCtx = (over = {}) => {
  const { files: overFiles, ...rest } = over;
  return {
    files: {
      claude: '@AGENTS.md',
      agents:
        '## Session startup\nread state/ and CONSTITUTION.md, run verify\n' +
        '## Verification\n`x`\n## Definition of done\nx\n## Session handoff\nx',
      constitution: '# c',
      features: featuresFixture('| t-001 | A | ✅ | tester | — | ok |'),
      journal: null,
      stateFiles: [],
      ...overFiles
    },
    target: '/nonexistent',
    freshness: {},
    ...rest
  };
};

// ── Bug 1 ─────────────────────────────────────────────────────────────────────
// `xcodebuild -list` took longer than the fixed 20s timeout, so no scheme was
// found and verify.sh would have shipped a placeholder.
test('bug 1: a probe can declare its own timeout', () => {
  const profile = {
    probe: { fast: 'echo quick', slow: { cmd: 'echo slow', timeout: 90_000 } }
  };
  const out = runProbes(profile, process.cwd());
  assert.equal(out.fast, 'quick');
  assert.equal(out.slow, 'slow', 'object-form probes must still run');
});

test('bug 1: the iOS scheme probe still declares a long timeout', () => {
  const spec = iosProfile.probe.schemesJson;
  assert.equal(typeof spec, 'object', 'schemesJson must use the { cmd, timeout } form');
  assert.ok(spec.timeout >= 60_000, `timeout must stay >= 60s, got ${spec.timeout}`);
});

// ── Bug 2 ─────────────────────────────────────────────────────────────────────
// git config user.name "Jovanes Jovanotti" produced "state/Jovanes Jovanotti.md".
test('bug 2: usernames are slugified for filenames', () => {
  assert.equal(slugifyUser('Jovanes Jovanotti'), 'jovanes-jovanotti');
  assert.equal(slugifyUser('ALFIN'), 'alfin');
  assert.equal(slugifyUser('a.b@c'), 'a-b-c');
  assert.equal(slugifyUser(''), 'unknown', 'empty name must not produce an empty filename');
  assert.equal(slugifyUser(null), 'unknown');
  assert.ok(!slugifyUser('Jovanes Jovanotti').includes(' '), 'no spaces in a filename');
});

// ── Bug 3 ─────────────────────────────────────────────────────────────────────
// The staleness check used filesystem mtime, which `git checkout` resets — so
// switching branches silently made a stale state file look fresh.
test('bug 3: staleness is judged on commit dates, not mtime', () => {
  const stateFiles = [{ name: 's.md', rel: 'state/s.md', content: '# s' }];
  const newestOwnCommit = new Date('2026-01-02T00:00:00Z');

  const stale = runChecks(
    baseCtx({
      files: { stateFiles },
      freshness: {
        'state/s.md': { committed: new Date('2026-01-01T00:00:00Z'), newestOwnCommit }
      }
    })
  );
  const staleCheck = stale
    .find((c) => c.id === 'drift')
    .checks.find((c) => /keep up with their owner/i.test(c.label));
  assert.equal(staleCheck.pass, false, 'a state file behind its owner must be flagged');

  const fresh = runChecks(
    baseCtx({
      files: { stateFiles },
      freshness: {
        'state/s.md': { committed: new Date('2026-01-03T00:00:00Z'), newestOwnCommit }
      }
    })
  );
  const freshCheck = fresh
    .find((c) => c.id === 'drift')
    .checks.find((c) => /keep up with their owner/i.test(c.label));
  assert.equal(freshCheck.pass, true, 'a state file newer than that work must pass');
});

// ── Bug 4 ─────────────────────────────────────────────────────────────────────
// A rotation half-failed: archive files were written but FEATURES.md kept the
// inline detail. The audit must refuse to go green on that state.
test('bug 4: a closed feature left inline is flagged as unrotated', () => {
  const withDetail = featuresFixture(
    '| t-001 | A | ✅ | tester | — | ok |',
    '### t-001 · A\n\n- **Status:** ✅ done\n'
  );
  const cats = runChecks(baseCtx({ files: { features: withDetail } }));
  const check = cats
    .find((c) => c.id === 'features')
    .checks.find((c) => /rotated to archive/i.test(c.label));
  assert.equal(check.pass, false, 'inline detail on a ✅ feature must fail');
  assert.match(check.detail, /t-001/);

  const rotated = runChecks(baseCtx());
  const ok = rotated
    .find((c) => c.id === 'features')
    .checks.find((c) => /rotated to archive/i.test(c.label));
  assert.equal(ok.pass, true, 'no inline detail on ✅ features must pass');
});

// ── Bug 5 ─────────────────────────────────────────────────────────────────────
// create crashed outright when a toolchain was absent: probes returned null,
// placeholders survived rendering, and assertNoPlaceholders aborted the run.
test('bug 5: generating works when the toolchain is not installed', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug5-'));
  try {
    // A Flutter project on a machine with no Flutter installed.
    await writeFile(path.join(dir, 'pubspec.yaml'), 'name: fixture\n');
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    const out = execFileSync(
      'node',
      [path.join(SCRIPTS, 'create.mjs'), '--target', dir, '--profile', 'standard'],
      { encoding: 'utf8' }
    );
    assert.match(out, /flutter/i, 'should detect the flutter profile');
    assert.match(out, /WRITTEN\s+AGENTS\.md/, 'should write files rather than crash');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ── Bug 6 ─────────────────────────────────────────────────────────────────────
// create generated alongside an existing CLAUDE.md, leaving two competing
// harnesses — the agent followed the old one and never read the new files.
test('bug 6a: an existing CLAUDE.md without the pointer is a conflict', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug6-'));
  try {
    await writeFile(path.join(dir, 'CLAUDE.md'), '# Old harness\n\nRead progress.md.\n');
    await writeFile(path.join(dir, 'progress.md'), '# history\n');

    const legacy = await detectLegacy(dir);
    assert.ok(legacy.hasLegacy, 'must report the repo as already harnessed');
    assert.ok(legacy.claudeConflict, 'a CLAUDE.md without @AGENTS.md is a conflict');
    assert.ok(
      legacy.found.some((f) => f.file === 'progress.md'),
      'known legacy files must be listed'
    );

    // A pointer-only CLAUDE.md is not a conflict.
    await writeFile(path.join(dir, 'CLAUDE.md'), '@AGENTS.md\n');
    const clean = await detectLegacy(dir);
    assert.equal(clean.claudeConflict, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('bug 6b: create refuses to write into an already-harnessed repo', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug6b-'));
  try {
    await writeFile(path.join(dir, 'CLAUDE.md'), '# Old harness\n');
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    let code = 0;
    let out = '';
    try {
      out = execFileSync('node', [path.join(SCRIPTS, 'create.mjs'), '--target', dir], {
        encoding: 'utf8'
      });
    } catch (e) {
      code = e.status;
      out = e.stdout ?? '';
    }
    assert.equal(code, 2, 'must exit 2 rather than writing');
    assert.match(out, /refusing to write/i);
    assert.match(out, /migrate/i, 'must point at the migration path');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('bug 6c: the CLAUDE.md wiring check is critical, not ordinary', () => {
  const cats = runChecks(baseCtx({ files: { claude: '# old harness, no pointer' } }));
  const check = cats
    .find((c) => c.id === 'files')
    .checks.find((c) => /points to AGENTS\.md/i.test(c.label));
  assert.equal(check.pass, false);
  assert.equal(
    check.severity,
    'critical',
    'an unreachable harness must not average away against passing checks'
  );
});

test('bug 6d: the iOS deployment target probe searches nested projects', () => {
  const cmd = iosProfile.probe.deploymentTarget;
  assert.match(cmd, /find/, 'must search recursively, not glob the repo root');
  assert.match(cmd, /maxdepth/, 'must bound the search depth');
  assert.ok(
    !/^grep -m1 -o 'IPHONEOS_DEPLOYMENT_TARGET.*\*\.xcodeproj/.test(cmd),
    'must not go back to the root-only glob'
  );
});

// ── Bug 7 ─────────────────────────────────────────────────────────────────────
// AGENTS.md carried a hand-copied "Knowledge graphs" section on one project
// and not another, and the wording drifted between the two copies. Detection
// must be driven by what's actually installed in the target repo, and the
// section must vanish entirely — no dangling heading — when neither tool is.
test('bug 7a: neither graph tool installed produces an empty section', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug7a-'));
  try {
    const detected = detectKnowledgeGraphs(dir);
    assert.equal(detected.graphify, false);
    assert.equal(detected.codeReviewGraph, false);
    assert.equal(buildKnowledgeGraphsSection(detected, dir, 'standard'), '');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('bug 7b: both graph tools installed are both detected and both documented', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug7b-'));
  try {
    await mkdir(path.join(dir, 'graphify-out'), { recursive: true });
    await mkdir(path.join(dir, '.git', 'hooks'), { recursive: true });
    await writeFile(
      path.join(dir, '.mcp.json'),
      JSON.stringify({ mcpServers: { 'code-review-graph': { command: 'uvx' } } })
    );
    await writeFile(path.join(dir, '.git', 'hooks', 'pre-commit'), '# Installed by code-review-graph\n');

    const detected = detectKnowledgeGraphs(dir);
    assert.equal(detected.graphify, true);
    assert.equal(detected.codeReviewGraph, true);

    const section = buildKnowledgeGraphsSection(detected, dir, 'standard');
    assert.match(section, /## Knowledge graphs/);
    assert.match(section, /code-review-graph \(MCP tools\)/);
    assert.match(section, /\*\*graphify\*\*/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('bug 7c: create.mjs writes the section into AGENTS.md only when a tool is detected', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug7c-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir });
    await mkdir(path.join(dir, '.code-review-graph'), { recursive: true });

    execFileSync('node', [path.join(SCRIPTS, 'create.mjs'), '--target', dir, '--profile', 'standard'], {
      encoding: 'utf8'
    });

    const agents = await readFile(path.join(dir, 'AGENTS.md'), 'utf8');
    assert.match(agents, /## Knowledge graphs/);
    assert.match(agents, /code-review-graph/);
    assert.doesNotMatch(agents, /\{\{KNOWLEDGE_GRAPHS_SECTION\}\}/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ── Bug 8 ─────────────────────────────────────────────────────────────────────
// Detection is OR-based, but the generated prose asserted every integration
// unconditionally: that git hooks auto-rebuild the graph, that `graphify-out/`
// is gitignored, and that four code-review-graph skills are installed. A real
// repo (twyne-ios) tripped all three — detected via `graphify-out/` and
// `.mcp.json` with no hooks at all, so AGENTS.md told the agent a two-week-stale
// graph refreshed itself. Claim only what was observed.
test('bug 8a: a bare install claims no hooks, no gitignore rule, no skills', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug8a-'));
  try {
    await mkdir(path.join(dir, 'graphify-out'), { recursive: true });
    await writeFile(
      path.join(dir, '.mcp.json'),
      JSON.stringify({ mcpServers: { 'code-review-graph': { command: 'uvx' } } })
    );

    const detected = detectKnowledgeGraphs(dir);
    assert.equal(detected.graphify, true, 'graphify-out/ still means installed');
    assert.equal(detected.codeReviewGraph, true, '.mcp.json still means installed');
    assert.equal(detected.graphifyHook, false);
    assert.equal(detected.graphifyIgnored, false);
    assert.equal(detected.crgPostToolUse, false);
    assert.equal(detected.crgPreCommit, false);
    assert.deepEqual(detected.crgSkills, []);

    const section = buildKnowledgeGraphsSection(detected, dir, 'standard');
    assert.doesNotMatch(section, /Auto-rebuilds on/, 'must not claim hooks that do not exist');
    assert.doesNotMatch(section, /no manual re-sync needed/);
    assert.doesNotMatch(section, /is gitignored/, 'must not claim an ignore rule that is absent');
    assert.doesNotMatch(section, /packaged skills/, 'must not point at uninstalled skills');
    assert.match(section, /No graphify git hooks were detected/);
    assert.match(section, /no auto-update hook was detected/);
    assert.match(section, /not\*\* in `\.gitignore`/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('bug 8b: a fully wired install keeps every claim', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug8b-'));
  try {
    await mkdir(path.join(dir, 'graphify-out'), { recursive: true });
    await mkdir(path.join(dir, '.git', 'hooks'), { recursive: true });
    await writeFile(path.join(dir, '.git', 'hooks', 'post-commit'), '# graphify-hook-start\n');
    await writeFile(path.join(dir, '.git', 'hooks', 'pre-commit'), '# Installed by code-review-graph\n');
    await writeFile(path.join(dir, '.gitignore'), 'node_modules/\ngraphify-out/\n');
    await mkdir(path.join(dir, '.claude'), { recursive: true });
    await writeFile(
      path.join(dir, '.claude', 'settings.json'),
      JSON.stringify({
        hooks: {
          PostToolUse: [
            { matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'code-review-graph update' }] }
          ]
        }
      })
    );
    for (const skill of ['debug-issue', 'explore-codebase', 'refactor-safely', 'review-changes']) {
      await mkdir(path.join(dir, '.claude', 'skills', skill), { recursive: true });
      await writeFile(path.join(dir, '.claude', 'skills', skill, 'SKILL.md'), '# skill\n');
    }

    const detected = detectKnowledgeGraphs(dir);
    assert.equal(detected.graphifyHook, true);
    assert.equal(detected.graphifyIgnored, true);
    assert.equal(detected.crgPostToolUse, true);
    assert.equal(detected.crgPreCommit, true);
    assert.equal(detected.crgSkills.length, 4);

    const section = buildKnowledgeGraphsSection(detected, dir, 'standard');
    assert.match(section, /Auto-rebuilds on `git commit`/);
    assert.match(section, /no manual re-sync needed/);
    assert.match(section, /`graphify-out\/` is gitignored/);
    assert.match(section, /Prefer the packaged skills/);
    assert.match(section, /`debug-issue`/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('bug 8c: a malformed .claude/settings.json is not read as a working hook', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug8c-'));
  try {
    await mkdir(path.join(dir, '.code-review-graph'), { recursive: true });
    await mkdir(path.join(dir, '.claude'), { recursive: true });
    // Mentions the tool, but is not valid JSON — a substring check would pass.
    await writeFile(
      path.join(dir, '.claude', 'settings.json'),
      '{ "hooks": { "PostToolUse": [ code-review-graph update'
    );

    const detected = detectKnowledgeGraphs(dir);
    assert.equal(detected.codeReviewGraph, true);
    assert.equal(detected.crgPostToolUse, false, 'unparseable settings must not count as wired');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('bug 8d: a commented-out gitignore rule does not count', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hk-bug8d-'));
  try {
    await mkdir(path.join(dir, 'graphify-out'), { recursive: true });
    await writeFile(path.join(dir, '.gitignore'), '# graphify-out/\nbuild/\n');
    assert.equal(detectKnowledgeGraphs(dir).graphifyIgnored, false);

    await writeFile(path.join(dir, '.gitignore'), '/graphify-out\n');
    assert.equal(detectKnowledgeGraphs(dir).graphifyIgnored, true, 'leading slash is the same rule');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ── Bug 9 ─────────────────────────────────────────────────────────────────────
// The placeholder check failed on any {{TOKEN}}, including one merely named in
// prose, so this repo's own audit cried wolf on every CI run. Quoting alone is
// not enough to excuse a token: the templates put real ones in backticks and
// fences too (`{{VERIFY_PRIMARY}}`), and those must still be caught.
const placeholderCheck = (files) =>
  runChecks(baseCtx({ files }))
    .find((c) => c.id === 'drift')
    .checks.find((c) => /placeholders left/i.test(c.label));
const stateWith = (content) => ({ stateFiles: [{ name: 's.md', rel: 'state/s.md', content }] });

test('bug 9a: a placeholder named in inline code or a fence is not a leftover', () => {
  for (const text of [
    '| `x.md` | Added `{{VERIFY_PRIMARY}}` placeholder | hk-014 |',
    'a row citing `` `{{FOO}}` `` in backticks',
    '```\nFAIL  Found: {{VERIFY_COMMANDS}}.\n```',
    '~~~text\nFound: {{FOO}}\n~~~'
  ]) {
    const check = placeholderCheck(stateWith(text));
    assert.equal(check.pass, true, `${text}\n${check.detail}`);
  }
});

test('bug 9b: a bare placeholder is still a leftover, in any harness file', () => {
  const text = 'quoted `{{QUOTED}}` but live {{LIVE}}';
  for (const files of [
    stateWith(text),
    { agents: text },
    { constitution: text },
    { features: text }
  ]) {
    const check = placeholderCheck(files);
    assert.equal(check.pass, false);
    assert.match(check.detail, /\{\{LIVE\}\}/);
    assert.doesNotMatch(check.detail, /QUOTED/);
  }
});

test('bug 9c: malformed quoting never hides a leftover', () => {
  assert.equal(placeholderCheck(stateWith('```\ncode\n\n{{LIVE}}')).pass, false, 'unclosed fence');
  assert.equal(placeholderCheck(stateWith('stray ` then {{LIVE}}')).pass, false, 'stray backtick');
  // An unclosed fence in one file must not swallow the next file.
  assert.equal(
    placeholderCheck({ agents: '```\nx', ...stateWith('{{LIVE}}\n```') }).pass,
    false,
    'fences do not span files'
  );
});

test('bug 9d: every placeholder in an unfilled template is caught, quoted or not', async () => {
  const templates = path.join(SCRIPTS, '..', 'templates');
  for (const [name, asFiles] of [
    ['AGENTS.md.template', (t) => ({ agents: t })],
    ['CONSTITUTION.md.template', (t) => ({ constitution: t })],
    ['FEATURES.md.template', (t) => ({ features: t })],
    ['state.md.template', stateWith]
  ]) {
    const raw = await readFile(path.join(templates, name), 'utf8');
    const tokens = new Set(raw.match(/\{\{[A-Za-z0-9_]+\}\}/g));
    assert.ok(tokens.size > 0, name);
    const { detail } = placeholderCheck(asFiles(raw));
    for (const t of tokens) assert.ok(detail.includes(t), `${name}: ${t} was missed`);
  }
});

test('bug 9e: one unfilled quoted placeholder is caught when its line is otherwise filled', () => {
  const check = placeholderCheck({
    agents: '4. Run `{{VERIFY_PRIMARY}}` to confirm a clean baseline before editing.'
  });
  assert.equal(check.pass, false);
  const branches = placeholderCheck({
    constitution: '- Base branch for PRs: `main`. Feature branches: `{{BRANCH_PATTERN}}`.'
  });
  assert.equal(branches.pass, false);
});
