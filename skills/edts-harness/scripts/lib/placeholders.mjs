import { readFileSync, readdirSync } from 'node:fs';
import { TEMPLATES_DIR } from './render.mjs';
import { PLACEHOLDER } from './parse.mjs';

const tokensIn = (text) => [...text.matchAll(PLACEHOLDER)].map((m) => m[0]);
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// One pattern per placeholder per template line: that token still in place, the
// line's other placeholders filled with anything.
let cachedPatterns;
function templatePatterns() {
  cachedPatterns ??= readdirSync(TEMPLATES_DIR)
    .filter((name) => name.endsWith('.md.template'))
    .flatMap((name) => readFileSync(`${TEMPLATES_DIR}/${name}`, 'utf8').split('\n'))
    .flatMap((line) => {
      const tokens = tokensIn(line);
      const literals = line.trim().split(PLACEHOLDER).map(escapeRegExp);
      return tokens.map((token, i) => ({
        token,
        re: new RegExp(
          `^${literals.reduce((acc, lit, j) => acc + (j - 1 === i ? escapeRegExp(token) : '.*') + lit)}$`
        )
      }));
    });
  return cachedPatterns;
}

// Blanks fenced blocks and inline code spans. Unclosed quoting is left alone, so
// malformed markdown can only cause a report, never hide a leftover.
function stripCode(text) {
  const out = [];
  let fence = null;
  for (const line of text.split('\n')) {
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      fence.lines.push(line);
      const closes =
        marker && marker[1][0] === fence.marker[0] &&
        marker[1].length >= fence.marker.length && !marker[2].trim();
      if (closes) fence = null;
    } else if (marker && !(marker[1][0] === '`' && marker[2].includes('`'))) {
      fence = { marker: marker[1], lines: [line] };
    } else {
      out.push(line);
    }
  }
  if (fence) out.push(...fence.lines);
  return out.map((l) => l.replace(/(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/g, '')).join('\n');
}

// Tokens in one harness file that were never filled in. A token quoted as code is
// normally just being talked about — unless its line is still the template's own,
// because templates quote real placeholders too (`{{VERIFY_PRIMARY}}`).
export function findLeftoverPlaceholders(text) {
  const live = tokensIn(stripCode(text));
  const quoted = text
    .split('\n')
    .filter((line) => line.includes('{{'))
    .flatMap((line) =>
      templatePatterns().filter((p) => p.re.test(line.trim())).map((p) => p.token)
    );
  return [...new Set([...live, ...quoted])];
}
