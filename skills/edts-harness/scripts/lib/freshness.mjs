import path from 'node:path';
import { runProbe, slugifyUser } from './probe.mjs';

// For each committed state file: when it was last committed, and the newest later
// commit by the person it belongs to (null if none).
//
// Only the owner's own non-merge commits count. A merge commit is always newer
// than the state file inside the PR it lands, and a teammate's work says nothing
// about whether *your* state is current — counting either cries wolf.
//
// Dates come from commits, never the filesystem: `git checkout` resets mtime.
export function readFreshness(target, stateFiles) {
  const result = {};
  for (const { rel } of stateFiles) {
    const last = runProbe(`git log -1 --format='%H %cI' -- "${rel}"`, target, 5000);
    if (!last) continue; // not a git repo, or never committed
    const [hash, iso] = last.split(' ');
    const owner = path.basename(rel, '.md');
    const later = runProbe(`git log --no-merges --format='%cI %an' ${hash}..HEAD`, target, 5000);
    const own = (later ?? '')
      .split('\n')
      .map((line) => /^(\S+) (.*)$/.exec(line))
      .filter((m) => m && slugifyUser(m[2]) === owner)
      .map((m) => new Date(m[1]));
    result[rel] = {
      committed: new Date(iso),
      newestOwnCommit: own.length ? new Date(Math.max(...own)) : null
    };
  }
  return result;
}
