/** pnpm validate [map...] [--json] */
import { parseArgs } from 'node:util';
import { playLength } from '../src/core/index.ts';
import { fail, formatIssue, loadMap, mapNames } from './lib.ts';

const { values, positionals } = parseArgs({ options: { json: { type: 'boolean' } }, allowPositionals: true });
const known = mapNames();
const unknown = positionals.filter((name) => !known.includes(name));
if (unknown.length) fail(`No such map: ${unknown.join(', ')}. Available: ${known.join(', ')}`);

const results = (positionals.length ? positionals : known).map((name) => {
  const { map, issues } = loadMap(name);
  const ok = !issues.some((issue) => issue.severity === 'error');
  const paced = ok && map !== null && (map.timeline.pace !== undefined || map.timeline.chapters.length > 0);
  return { map: name, ok, issues, ...(paced ? { playSeconds: playLength(map) } : {}) };
});

if (values.json) {
  console.log(JSON.stringify(results, null, 2));
} else {
  for (const { map, ok, issues, playSeconds } of results) {
    const plays = playSeconds === undefined ? '' : `  (plays in ${playSeconds.toFixed(1)} s)`;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${map}${plays}`);
    for (const issue of issues) console.log(formatIssue(issue));
  }
}
process.exitCode = results.every((result) => result.ok) ? 0 : 1;
