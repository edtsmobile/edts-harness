#!/usr/bin/env node
// EDTS Harness audit: static checks over CLAUDE.md / AGENTS.md / TASKS.md,
// rendered into a single-file HTML report from templates/audit-report.html.
// No project commands are executed.
import { access, readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE_PATH = path.join(SKILL_ROOT, 'templates', 'audit-report.html');
const STATUSES = ['NOT STARTED', 'IN PROGRESS', 'DONE', 'BLOCKED'];
const WIB_DATE_RE = /(Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})\s+(\d{1,2})[.:](\d{2})\s*WIB/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FRESHNESS_DAYS = 30;
const MAX_AGENTS_LINES = 400;

// ---------- CLI ----------

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) { args._.push(token); continue; }
    const [rawKey, inlineValue] = token.slice(2).split('=', 2);
    const key = rawKey.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (inlineValue !== undefined) args[key] = inlineValue;
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) { args[key] = argv[i + 1]; i += 1; }
    else args[key] = true;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage: node scripts/audit-harness.mjs [--target DIR] [--output FILE] [--json] [--min-score N]

Audits the EDTS harness (CLAUDE.md, AGENTS.md, TASKS.md) in a project and writes
a single-file HTML report (default: harness-audit.html inside the target).

  --target DIR     Project to audit (default: cwd)
  --output FILE    Report path (default: <target>/harness-audit.html)
  --json           Also print results as JSON
  --min-score N    Exit code 1 when overall score < N (default 70)`);
  process.exit(0);
}

// ---------- IO helpers ----------

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

async function readIfExists(p) {
  return (await exists(p)) ? readFile(p, 'utf8') : null;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

// ---------- Parsing ----------

// Split a markdown document into { heading, level, body } sections on ## headings.
function splitSections(markdown) {
  const sections = [];
  let current = null;
  let inFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^(```|~~~)/.test(line.trim())) inFence = !inFence;
    const match = !inFence && line.match(/^(#{2,3})\s+(.*)$/);
    if (match) {
      current = { heading: match[2].trim(), level: match[1].length, body: [] };
      sections.push(current);
    } else if (current) {
      current.body.push(line);
    }
  }
  return sections.map((s) => ({ ...s, body: s.body.join('\n') }));
}

function findSection(sections, pattern, level = 2) {
  return sections.find((s) => s.level === level && pattern.test(s.heading)) ?? null;
}

// Body of a level-2 section including its level-3 subsections.
function sectionWithChildren(sections, pattern) {
  const index = sections.findIndex((s) => s.level === 2 && pattern.test(s.heading));
  if (index === -1) return null;
  let body = sections[index].body;
  for (let i = index + 1; i < sections.length && sections[i].level > 2; i += 1) {
    body += `\n### ${sections[i].heading}\n${sections[i].body}`;
  }
  return { heading: sections[index].heading, body };
}

// Headings are navigation aids, not a contract. These aliases keep the static report useful while
// allowing the invoking agent to make the final semantic call from the section's actual content.
const SECTION_PURPOSE_PATTERNS = {
  startup: /session\s*(?:startup|start)|(?:getting|before)\s*started|work(?:ing)?\s*session|workflow/i,
  overview: /project\s*(?:overview|guide|context|summary|information)|(?:about|understanding)\s+(?:this\s+)?(?:project|repository|repo|codebase)|repository\s*(?:overview|guide|context)|codebase\s*(?:overview|guide|context)/i,
  verification: /verification|validat(?:e|ion)|quality\s*(?:checks|gates)|(?:testing|test)\s*(?:and|&)\s*(?:quality|validation)|how\s+to\s+(?:test|verify)|checks/i,
  handoff: /session\s*(?:handoff|continuity|wrap(?:-|\s)?up)|(?:continue|resum(?:e|ing))\s*(?:work|later)|next\s*(?:session|steps)|work\s*continuity/i
};

function parseWibDate(text) {
  const m = text.match(WIB_DATE_RE);
  if (!m) return null;
  const [, , day, month, year, hour, minute] = m;
  // WIB is UTC+7.
  return new Date(Date.UTC(Number(year), MONTHS.indexOf(month), Number(day), Number(hour) - 7, Number(minute)));
}

// Body text of a single "### <name>" subsection within a task's markdown.
function extractSubsection(taskBody, name) {
  const m = taskBody.match(new RegExp(`###\\s+${name}\\s*\\n([\\s\\S]*?)(?=\\n###\\s|$)`, 'i'));
  return m ? m[1].trim() : '';
}

const CHECKLIST_ITEM_RE = /^\s*[-*]\s*\[[ xX]\]/m;
const PROGRESS_TABLE_HEADER_RE = /\|\s*status\s*\|\s*sub-?task\s*\|\s*pic\s*\|\s*evidence\s*\|/i;
const TABLE_DIVIDER_RE = /^\|(?:[\s:-]+\|){3,}$/;
// ⚪️ may or may not carry the U+FE0F variation selector.
const STATUS_SYMBOL_CELL_RE = /^(⚪️?|🟡|🔴|✅)$/u;
const DONE_SYMBOL_CELL_RE = /^✅$/u;
// All four sub-task icons documented somewhere in the TASKS.md header.
const LEGEND_RE = /⚪[\s\S]{0,200}🟡[\s\S]{0,200}🔴[\s\S]{0,200}✅/u;

function isEmptyOrNone(text) {
  return text.trim() === '' || /^none\.?$/i.test(text.trim());
}

// Data rows of a "Status | Sub-Task | PIC | Evidence" table: pipe rows excluding the header and divider.
function progressDataRows(text) {
  return text.split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('|') && l.endsWith('|'))
    .filter((l) => !PROGRESS_TABLE_HEADER_RE.test(l) && !TABLE_DIVIDER_RE.test(l));
}

function firstCell(row) {
  return row.split('|')[1]?.trim() ?? '';
}

function parseTasks(markdown) {
  if (!markdown) return [];
  const tasks = [];
  for (const section of splitSections(markdown)) {
    if (section.level !== 2) continue;
    const body = sectionBodyWithChildren(markdown, section.heading);
    const statusMatch = body.match(/status[:*\s]*[:]?\s*(NOT STARTED|IN PROGRESS|DONE|BLOCKED)/i);
    const picMatch = body.match(/^\s*-\s*\*\*PIC:?\*\*:?\s*(.+?)\s*$/im);
    const dateLine = body.split(/\r?\n/).find((l) => /date/i.test(l) && WIB_DATE_RE.test(l)) ?? '';
    const descriptionText = extractSubsection(body, 'Description');
    const progressText = extractSubsection(body, 'Progress');
    tasks.push({
      title: section.heading,
      status: statusMatch ? statusMatch[1].toUpperCase() : null,
      pic: picMatch ? picMatch[1].trim() : null,
      dateText: dateLine.match(WIB_DATE_RE)?.[0] ?? null,
      date: parseWibDate(body),
      descriptionText,
      progressText,
      hasSection: {
        description: /###\s+Description/i.test(body),
        progress: /###\s+Progress/i.test(body),
        decisions: /###\s+Decisions/i.test(body),
        blockers: /###\s+Blockers/i.test(body)
      }
    });
  }
  return tasks;
}

// For TASKS.md, each ## task owns everything until the next ## heading.
function sectionBodyWithChildren(markdown, heading) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => l.match(/^##\s+(.*)$/)?.[1]?.trim() === heading);
  if (start === -1) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^##\s+/.test(l));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
}

// Extract doc paths referenced in AGENTS.md: markdown links and inline-code paths.
function referencedDocPaths(agents) {
  if (!agents) return [];
  const found = new Set();
  for (const [, target] of agents.matchAll(/\]\(([^)#\s]+\.md)\)/g)) found.add(target);
  for (const [, target] of agents.matchAll(/`([\w./-]+\/[\w.-]+\.md)`/g)) found.add(target);
  return [...found].filter((p) => !/^https?:/.test(p) && !['AGENTS.md', 'CLAUDE.md', 'TASKS.md'].includes(p));
}

// Archived task files in <target>/archived/tasks/yyyy/mm/dd (history for tasks no longer in TASKS.md).
async function countArchivedTasks(target) {
  try {
    const entries = await readdir(path.join(target, 'archived', 'tasks'), { recursive: true });
    return entries.filter((e) => e.toLowerCase().endsWith('.md')).length;
  } catch {
    return 0;
  }
}

// Detect a real docs folder in the target (used by the "if any" docs checks).
async function detectDocsFolder(target) {
  for (const name of ['docs', 'doc', 'documentation']) {
    try {
      const entries = await readdir(path.join(target, name));
      if (entries.some((e) => e.toLowerCase().endsWith('.md'))) return name;
    } catch { /* not present */ }
  }
  return null;
}

// ---------- Checks ----------

function check(pass, label, detail, fix) {
  return { pass: Boolean(pass), label, detail: detail ?? '', fix: pass ? null : fix ?? null };
}

function buildCategories({ claude, agents, tasksRaw, tasks, target, docPathResults, docsFolder, archivedCount }) {
  const sections = agents ? splitSections(agents) : [];
  const docsAvailable = Boolean(docsFolder) || docPathResults.length > 0;
  const startup = agents ? sectionWithChildren(sections, SECTION_PURPOSE_PATTERNS.startup) : null;
  const overview = agents ? sectionWithChildren(sections, SECTION_PURPOSE_PATTERNS.overview) : null;
  const verification = agents ? sectionWithChildren(sections, SECTION_PURPOSE_PATTERNS.verification) : null;
  const handoff = agents ? sectionWithChildren(sections, SECTION_PURPOSE_PATTERNS.handoff) : null;

  const files = {
    id: 'files',
    name: 'Files & Wiring',
    checks: [
      check(claude !== null, 'CLAUDE.md exists',
        claude !== null ? 'Found at project root.' : 'Not found at project root.',
        'Create CLAUDE.md containing only "@AGENTS.md".'),
      check(claude !== null && /@AGENTS\.md/.test(claude), 'CLAUDE.md references @AGENTS.md',
        claude !== null && /@AGENTS\.md/.test(claude) ? 'Import line present.' : 'No "@AGENTS.md" line found.',
        'Add "@AGENTS.md" at the top of CLAUDE.md.'),
      check(agents !== null, 'AGENTS.md exists',
        agents !== null ? 'Found at project root.' : 'Not found at project root.',
        'Run edts-harness Setup mode to generate AGENTS.md.'),
      check(tasksRaw !== null, 'TASKS.md exists',
        tasksRaw !== null ? 'Found at project root.' : 'Not found at project root.',
        'Run edts-harness Setup mode to generate TASKS.md.')
    ]
  };

  const agentsCat = {
    id: 'agents',
    name: 'AGENTS.md Structure',
    checks: [
      check(startup, 'Session-start procedure present',
        startup ? `Found section serving this purpose: "## ${startup.heading}".` : 'No section for starting a work session was detected.',
        'Add a section describing what to do before implementation work begins; any clear heading is fine.'),
      check(startup && /edts-harness/i.test(startup.body) && /mandatory/i.test(startup.body), 'Startup mandates invoking edts-harness skill',
        !startup ? 'No startup section.'
          : /edts-harness/i.test(startup.body) && /mandatory/i.test(startup.body)
            ? 'Startup requires invoking the edts-harness skill as mandatory.'
            : 'Startup does not mandate invoking the edts-harness skill.',
        'Make step 1 of Session Startup "Invoke the edts-harness skill (MANDATORY)" — every session, no exceptions.'),
      check(startup && /TASKS\.md/.test(startup.body), 'Startup checks TASKS.md',
        startup && /TASKS\.md/.test(startup.body) ? 'Startup references TASKS.md.' : 'Startup does not mention TASKS.md.',
        'Make step 1 of Session Startup "Read TASKS.md" with the BLOCKED / NOT STARTED ask-the-user rule.'),
      check(startup && /blocked|not started/i.test(startup.body), 'Startup handles BLOCKED / NOT STARTED tasks',
        startup && /blocked|not started/i.test(startup.body) ? 'Ask-the-user rule present.' : 'No rule for BLOCKED / NOT STARTED tasks.',
        'In Session Startup, require asking the user whether to continue or skip BLOCKED / NOT STARTED tasks.'),
      check(startup && /in progress/i.test(startup.body) && /immediately|before any code|real-?time|in place/i.test(startup.body), 'Status set to IN PROGRESS immediately on start',
        !startup ? 'No startup section.'
          : /in progress/i.test(startup.body) && /immediately|before any code|real-?time|in place/i.test(startup.body)
            ? 'Startup requires setting status to IN PROGRESS immediately, not deferred to session end.'
            : 'Startup does not require an immediate, real-time status update when work begins (resumed tasks can go stale until session end).',
        'State that the working task\'s status must be set to IN PROGRESS immediately when work starts — update the existing entry in place if resuming, not just at session end.'),
      check(startup && /verif|quality\s*checks?|test(?:ing)?/i.test(startup.body), 'Startup runs verification',
        startup && /verif|quality\s*checks?|test(?:ing)?/i.test(startup.body) ? 'Startup references verification or quality checks.' : 'Startup does not reference verification or quality checks.',
        'Add a step to run the project’s verification or quality checks.'),
      check(startup && (!docsAvailable || /docs?\b/i.test(startup.body)), 'Startup reads relevant docs',
        !startup ? 'No startup section.'
          : !docsAvailable ? 'No project docs detected — nothing to read.'
          : /docs?\b/i.test(startup.body) ? 'Startup references reading docs.' : 'Project has docs but startup never reads them.',
        'Add "read relevant docs for the task" as a Session Startup step.'),
      check(overview, 'Project-context section present',
        overview ? `Found section serving this purpose: "## ${overview.heading}".` : 'No section for project context was detected.',
        'Add a section covering the tech stack, features, docs, and structure; any clear heading is fine.'),
      check(overview && /tech\s*stack|stack|requirement|technology|platform|runtime|language/i.test(overview.body), 'Tech stack documented',
        overview && /tech\s*stack|stack|requirement|technology|platform|runtime|language/i.test(overview.body) ? 'Technology / requirements found in project context.' : 'No technology or requirements information found in project context.',
        'Document the project technology or requirements in the project-context section.'),
      check(overview && /features?\b|what\s+(?:it|the project)\s+(?:does|provides)|capabilit|functionality/i.test(overview.body), 'Features documented',
        overview && /features?\b|what\s+(?:it|the project)\s+(?:does|provides)|capabilit|functionality/i.test(overview.body) ? 'Project capabilities found in project context.' : 'No project capabilities found in project context.',
        'Describe the project features or capabilities in the project-context section.'),
      check(!docsFolder || (overview && new RegExp(`${docsFolder}/`, 'i').test(overview.body)), 'Docs hierarchy documented (if docs exist)',
        !docsFolder ? 'No docs folder detected — hierarchy not required.'
          : overview && new RegExp(`${docsFolder}/`, 'i').test(overview.body)
            ? `Overview references concrete paths under ${docsFolder}/.`
            : `Project has a ${docsFolder}/ folder but the overview does not map it.`,
        'Add the docs hierarchy under Project Overview: concrete paths with a concise explanation each.'),
      check(overview && /structure|hierarchy|folder|layout|director(?:y|ies)|files?/i.test(overview.body), 'Project structure documented',
        overview && /structure|hierarchy|folder|layout|director(?:y|ies)|files?/i.test(overview.body) ? 'Project layout found in project context.' : 'No project layout found in project context.',
        'Document the project folder hierarchy or layout in the project-context section.'),
      check(verification, 'Verification procedure present',
        verification ? `Found section serving this purpose: "## ${verification.heading}".` : 'No section for runnable verification checks was detected.',
        'Add a section listing only the checks this project actually has; any clear heading is fine.'),
      check(verification && (/```/.test(verification.body) || /`[^`\n]+`/.test(verification.body)), 'Verification commands are runnable',
        verification && (/```/.test(verification.body) || /`[^`\n]+`/.test(verification.body)) ? 'Commands present as code.' : 'No code-formatted commands found.',
        'Put verification commands in a fenced code block so they are copy-paste runnable.'),
      check(handoff, 'Session-continuity procedure present',
        handoff ? `Found section serving this purpose: "## ${handoff.heading}".` : 'No section for continuing or wrapping up a session was detected.',
        'Add a section explaining how to resume work and keep TASKS.md updated; any clear heading is fine.'),
      check(handoff && /TASKS\.md/.test(handoff.body), 'Handoff keeps TASKS.md updated',
        handoff && /TASKS\.md/.test(handoff.body) ? 'Handoff references TASKS.md.' : 'Handoff does not mention TASKS.md.',
        'Require updating TASKS.md on every change or decision in Session Handoff.')
    ]
  };

  const parseableDates = tasks.filter((t) => t.date);
  const sortedNewestFirst = parseableDates.length < 2
    || parseableDates.every((t, i, arr) => i === 0 || arr[i - 1].date >= t.date);
  const allSections = tasks.length > 0 && tasks.every((t) =>
    t.hasSection.description && t.hasSection.progress && t.hasSection.decisions && t.hasSection.blockers);
  const descriptionChecklistViolations = tasks.filter((t) => CHECKLIST_ITEM_RE.test(t.descriptionText));
  const progressNotTable = tasks.filter((t) =>
    t.hasSection.progress && !isEmptyOrNone(t.progressText) && !PROGRESS_TABLE_HEADER_RE.test(t.progressText));
  const progressStatusNotSymbol = tasks.filter((t) =>
    progressDataRows(t.progressText).some((row) => !STATUS_SYMBOL_CELL_RE.test(firstCell(row))));
  const missingPic = tasks.filter((t) => !t.pic);
  // A DONE task whose sub-tasks are all ✅ belongs in archived/tasks/, not in TASKS.md.
  const unarchived = tasks.filter((t) => {
    if (t.status !== 'DONE') return false;
    const rows = progressDataRows(t.progressText);
    return rows.length > 0 && rows.every((row) => DONE_SYMBOL_CELL_RE.test(firstCell(row)));
  });

  // With every task archived, TASKS.md legitimately holds no entries: the per-task checks below have
  // nothing to inspect and pass vacuously, as long as the archive actually has history.
  const noActive = tasks.length === 0;
  const vacuous = noActive && archivedCount > 0;
  const nothingToCheck = archivedCount > 0 ? 'No active tasks; history is archived.' : 'No tasks to check.';

  const tasksCat = {
    id: 'tasks',
    name: 'TASKS.md Format',
    checks: [
      // An empty TASKS.md is healthy once its history lives in archived/tasks/.
      check(tasks.length > 0 || archivedCount > 0, 'Task log has history (active or archived)',
        tasks.length > 0 ? `${tasks.length} active task(s) found.`
          : archivedCount > 0 ? `No active tasks; ${archivedCount} archived task file(s) in archived/tasks/.`
          : 'No "## <task title>" entries in TASKS.md and no archived/tasks/ history.',
        'Add a task entry per session: "## Title" with PIC, Status, Date, Description, Progress, Decisions, Blockers.'),
      check(noActive ? vacuous : tasks.every((t) => t.status && STATUSES.includes(t.status)), 'Every task has a valid status',
        noActive ? nothingToCheck
          : tasks.every((t) => t.status) ? 'All statuses are one of NOT STARTED | IN PROGRESS | DONE | BLOCKED.'
          : `Missing/invalid status on: ${tasks.filter((t) => !t.status).map((t) => `"${t.title}"`).join(', ')}.`,
        'Give every task a "- **Status:** <NOT STARTED | IN PROGRESS | DONE | BLOCKED>" line.'),
      check(noActive ? vacuous : tasks.every((t) => t.date), 'Every task has a WIB-formatted date',
        noActive ? nothingToCheck
          : tasks.every((t) => t.date) ? 'All dates match "Sun, 7 Apr 2026 13.00 WIB".'
          : `Missing/invalid date on: ${tasks.filter((t) => !t.date).map((t) => `"${t.title}"`).join(', ')}.`,
        'Use "- **Date:** Sun, 7 Apr 2026 13.00 WIB" (TZ=Asia/Jakarta date "+%a, %-d %b %Y %H.%M WIB").'),
      check(noActive ? vacuous : sortedNewestFirst, 'Tasks sorted newest first',
        noActive ? nothingToCheck
          : sortedNewestFirst ? 'Task dates are in descending order.' : 'Found an older task above a newer one.',
        'Reorder task entries so the most recent date is at the top.'),
      check(noActive ? vacuous : allSections, 'Tasks have Description / Progress / Decisions / Blockers',
        noActive ? nothingToCheck
          : allSections ? 'All tasks carry the four subsections.'
          : `Incomplete subsections on: ${tasks.filter((t) => !(t.hasSection.description && t.hasSection.progress && t.hasSection.decisions && t.hasSection.blockers)).map((t) => `"${t.title}"`).join(', ')}.`,
        'Give every task the four "### Description/Progress/Decisions/Blockers" subsections (use "None" when empty).'),
      check(noActive ? vacuous : descriptionChecklistViolations.length === 0, 'Description is not a checklist',
        noActive ? nothingToCheck
          : descriptionChecklistViolations.length === 0 ? 'No Description section uses "- [ ]" checkbox syntax.'
          : `Checklist syntax found in Description of: ${descriptionChecklistViolations.map((t) => `"${t.title}"`).join(', ')}.`,
        'Rewrite Description as a plain "-" list or prose — checkboxes/table rows belong in Progress, not Description.'),
      check(noActive ? vacuous : progressNotTable.length === 0, 'Progress uses table format (Status | Sub-Task | PIC | Evidence)',
        noActive ? nothingToCheck
          : progressNotTable.length === 0 ? 'Every non-empty Progress section is a "Status | Sub-Task | PIC | Evidence" table.'
          : `Progress is not a table on: ${progressNotTable.map((t) => `"${t.title}"`).join(', ')}.`,
        'Write Progress as a table with columns "Status | Sub-Task | PIC | Evidence" (or "None" when empty). When a row completes, flip only the Status cell and fill PIC + Evidence — never reword the Sub-Task cell.'),
      check(noActive ? vacuous : progressStatusNotSymbol.length === 0, 'Progress Status column uses ⚪️/🟡/🔴/✅ symbols',
        noActive ? nothingToCheck
          : progressStatusNotSymbol.length === 0 ? 'Every Progress row\'s Status cell is ⚪️, 🟡, 🔴, or ✅.'
          : `Non-symbol Status cell on: ${progressStatusNotSymbol.map((t) => `"${t.title}"`).join(', ')}.`,
        'Write each Progress row\'s Status cell as exactly one symbol — ⚪️ not started, 🟡 in progress, 🔴 blocked, ✅ done — not free text or checkboxes.'),
      check(noActive ? vacuous : missingPic.length === 0, 'Every task has a PIC',
        noActive ? nothingToCheck
          : missingPic.length === 0 ? 'All tasks carry a "- **PIC:**" line.'
          : `Missing PIC on: ${missingPic.map((t) => `"${t.title}"`).join(', ')}.`,
        'Add "- **PIC:** <name>" above the Status line, auto-filled from `git config user.name` (comma-separated for multiple developers).'),
      check(tasksRaw !== null && LEGEND_RE.test(tasksRaw ?? ''), 'Sub-task status legend present',
        tasksRaw === null ? 'TASKS.md is missing.'
          : LEGEND_RE.test(tasksRaw) ? 'Header documents ⚪️ / 🟡 / 🔴 / ✅.'
          : 'No legend for the sub-task status icons in the TASKS.md header.',
        'Add a legend to the TASKS.md header: ⚪️ Not Started, 🟡 In Progress, 🔴 Blocked, ✅ Done.'),
      check(unarchived.length === 0, 'Completed tasks are archived',
        unarchived.length === 0 ? 'No DONE task with all-✅ sub-tasks is left in TASKS.md.'
          : `Should be archived: ${unarchived.map((t) => `"${t.title}"`).join(', ')}.`,
        'Move each DONE task whose sub-tasks are all ✅ out of TASKS.md into archived/tasks/<yyyy>/<mm>/<dd>/<hh.mm>-<task-name>.md.')
    ]
  };

  const combined = `${agents ?? ''}\n${tasksRaw ?? ''}`;
  const leftoverPlaceholders = [...combined.matchAll(/\{\{[A-Z0-9_]+\}\}/g)].map((m) => m[0]);
  const agentsLines = agents ? agents.split(/\r?\n/).length : 0;
  const newestDate = parseableDates.length
    ? parseableDates.reduce((max, t) => (t.date > max ? t.date : max), parseableDates[0].date)
    : null;
  const ageDays = newestDate ? Math.floor((Date.now() - newestDate.getTime()) / 86_400_000) : null;
  const staleInProgress = tasks.slice(1).filter((t) => t.status === 'IN PROGRESS');
  const missingDocs = docPathResults.filter((d) => !d.exists);

  const quality = {
    id: 'quality',
    name: 'Quality Signals',
    checks: [
      check(agents !== null && leftoverPlaceholders.length === 0, 'No template placeholders left',
        agents === null ? 'AGENTS.md missing.'
          : leftoverPlaceholders.length === 0 ? 'No {{...}} tokens in AGENTS.md / TASKS.md.'
          : `Found: ${[...new Set(leftoverPlaceholders)].join(', ')}.`,
        'Replace every {{PLACEHOLDER}} token with real project content.'),
      check(docPathResults.length === 0 || missingDocs.length === 0, 'Referenced docs exist on disk',
        docPathResults.length === 0 ? 'No doc paths referenced (fine if the project has no docs).'
          : missingDocs.length === 0 ? `All ${docPathResults.length} referenced doc path(s) exist.`
          : `Missing: ${missingDocs.map((d) => d.path).join(', ')}.`,
        'Fix or remove doc paths in AGENTS.md that do not exist.'),
      check(agents !== null && agentsLines <= MAX_AGENTS_LINES, 'AGENTS.md stays concise',
        agents === null ? 'AGENTS.md missing.' : `${agentsLines} lines (limit ${MAX_AGENTS_LINES}).`,
        `Trim AGENTS.md below ${MAX_AGENTS_LINES} lines; move detail into docs/ and link to it.`),
      check(noActive ? vacuous : ageDays !== null && ageDays <= FRESHNESS_DAYS, 'TASKS.md is fresh',
        noActive ? nothingToCheck
          : ageDays === null ? 'No parseable task date.' : `Newest task is ${ageDays} day(s) old (limit ${FRESHNESS_DAYS}).`,
        'Stale task log: add or close out a task entry so TASKS.md reflects current state.'),
      check(tasks.length === 0 || staleInProgress.length === 0, 'No stale IN PROGRESS tasks',
        noActive ? nothingToCheck
          : staleInProgress.length === 0 ? 'Only the newest task (at most) is IN PROGRESS.'
          : `Older tasks still IN PROGRESS: ${staleInProgress.map((t) => `"${t.title}"`).join(', ')}.`,
        'Close older IN PROGRESS tasks as DONE or BLOCKED — one task = one session.')
    ]
  };

  return [files, agentsCat, tasksCat, quality];
}

function scoreLabel(score) {
  if (score >= 90) return 'Excellent';
  if (score >= 75) return 'Good';
  if (score >= 50) return 'Needs Attention';
  return 'Critical';
}

// ---------- Rendering ----------

function renderReport(template, { projectName, target, categories, tasks, generatedAt, filesPresence }) {
  const allChecks = categories.flatMap((c) => c.checks);
  const passCount = allChecks.filter((c) => c.pass).length;
  const overall = Math.round((passCount / allChecks.length) * 100);
  const donutDash = ((overall / 100) * 2 * Math.PI * 52).toFixed(1);

  const summaryChips = filesPresence.map(({ name, present }) =>
    `<span class="chip ${present ? 'ok' : 'missing'}">${present ? '✓' : '✕'} ${escapeHtml(name)}</span>`
  ).join('\n');

  const categoryCards = categories.map((cat) => {
    const passed = cat.checks.filter((c) => c.pass).length;
    const pct = Math.round((passed / cat.checks.length) * 100);
    const tone = pct >= 80 ? '' : pct >= 50 ? ' mid' : ' low';
    return `      <div class="cat-card${tone}">
        <div class="name">${escapeHtml(cat.name)}</div>
        <div class="frac">${passed}/${cat.checks.length} checks · ${pct}%</div>
        <div class="bar"><i style="width:${pct}%"></i></div>
      </div>`;
  }).join('\n');

  const checkSections = categories.map((cat) => {
    const passed = cat.checks.filter((c) => c.pass).length;
    const rows = cat.checks.map((c) => `        <tr>
          <td><span class="badge ${c.pass ? 'pass' : 'fail'}">${c.pass ? 'PASS' : 'FAIL'}</span></td>
          <td>${escapeHtml(c.label)}</td>
          <td class="detail">${escapeHtml(c.detail)}</td>
        </tr>`).join('\n');
    return `    <div class="cat-block">
      <h3>${escapeHtml(cat.name)} <span class="badge ${passed === cat.checks.length ? 'pass' : 'fail'}">${passed}/${cat.checks.length}</span></h3>
      <div class="tablewrap"><table>
        <thead><tr><th style="width:80px">Result</th><th style="width:34%">Check</th><th>Detail</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table></div>
    </div>`;
  }).join('\n');

  const tasksTable = tasks.length === 0
    ? '      <div class="empty">No task entries found in TASKS.md.</div>'
    : `      <table>
        <thead><tr><th>Task</th><th style="width:140px">Status</th><th style="width:240px">Date</th></tr></thead>
        <tbody>
${tasks.map((t) => {
  const status = t.status ?? 'INVALID';
  const cls = `st-${status.toLowerCase().replaceAll(' ', '-')}`;
  return `          <tr>
            <td>${escapeHtml(t.title)}</td>
            <td><span class="badge ${cls}">${escapeHtml(status)}</span></td>
            <td class="detail">${escapeHtml(t.dateText ?? 'missing / invalid')}</td>
          </tr>`;
}).join('\n')}
        </tbody>
      </table>`;

  const fixes = allChecks.filter((c) => !c.pass && c.fix);
  const recommendations = fixes.length === 0
    ? '      <p class="none">✓ No fixes needed — the harness passes every check.</p>'
    : `      <ol>
${fixes.slice(0, 8).map((c) => `        <li><b>${escapeHtml(c.label)}:</b> ${escapeHtml(c.fix)}</li>`).join('\n')}
      </ol>`;

  const replacements = {
    PROJECT_NAME: escapeHtml(projectName),
    TARGET_PATH: escapeHtml(target),
    GENERATED_AT: escapeHtml(generatedAt),
    OVERALL_SCORE: String(overall),
    OVERALL_LABEL: scoreLabel(overall),
    DONUT_DASH: donutDash,
    PASS_COUNT: String(passCount),
    FAIL_COUNT: String(allChecks.length - passCount),
    TOTAL_COUNT: String(allChecks.length),
    SUMMARY_CHIPS: summaryChips,
    CATEGORY_CARDS: categoryCards,
    CHECK_SECTIONS: checkSections,
    TASKS_TABLE: tasksTable,
    RECOMMENDATIONS: recommendations
  };

  let html = template;
  for (const [key, value] of Object.entries(replacements)) {
    html = html.split(`{{${key}}}`).join(value);
  }
  return { html, overall, passCount, total: allChecks.length };
}

// ---------- Main ----------

const target = path.resolve(args.target || args._[0] || process.cwd());
const minScore = Number(args.minScore ?? 70);
const output = path.resolve(args.output || path.join(target, 'harness-audit.html'));

const [claude, agents, tasksRaw, template] = await Promise.all([
  readIfExists(path.join(target, 'CLAUDE.md')),
  readIfExists(path.join(target, 'AGENTS.md')),
  readIfExists(path.join(target, 'TASKS.md')),
  readFile(TEMPLATE_PATH, 'utf8')
]);

const tasks = parseTasks(tasksRaw);
const docPathResults = await Promise.all(referencedDocPaths(agents ?? '').map(async (p) => ({
  path: p,
  exists: await exists(path.resolve(target, p))
})));

const docsFolder = await detectDocsFolder(target);
const archivedCount = await countArchivedTasks(target);
const categories = buildCategories({ claude, agents, tasksRaw, tasks, target, docPathResults, docsFolder, archivedCount });
const generatedAt = new Date().toLocaleString('en-GB', {
  timeZone: 'Asia/Jakarta', weekday: 'short', day: 'numeric', month: 'short',
  year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
}).replace(':', '.') + ' WIB';

const { html, overall, passCount, total } = renderReport(template, {
  projectName: path.basename(target),
  target,
  categories,
  tasks,
  generatedAt,
  filesPresence: [
    { name: 'CLAUDE.md', present: claude !== null },
    { name: 'AGENTS.md', present: agents !== null },
    { name: 'TASKS.md', present: tasksRaw !== null }
  ]
});

await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, html, 'utf8');

if (args.json) {
  console.log(JSON.stringify({ target, overall, passCount, total, categories, tasks }, null, 2));
} else {
  console.log(`EDTS Harness audit for ${target}`);
  console.log(`Overall: ${overall}/100 (${scoreLabel(overall)}) — ${passCount}/${total} checks passed`);
  for (const cat of categories) {
    const passed = cat.checks.filter((c) => c.pass).length;
    console.log(`  ${cat.name}: ${passed}/${cat.checks.length}`);
    for (const c of cat.checks.filter((x) => !x.pass)) console.log(`    FAIL ${c.label} — ${c.detail}`);
  }
  console.log(`Report: ${output}`);
}

if (overall < minScore) process.exitCode = 1;
