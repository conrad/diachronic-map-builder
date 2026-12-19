/** pnpm validate [map...] [--json] */
import { parseArgs } from 'node:util';
import { fail, formatIssue, loadMap, mapNames } from './lib.ts';

const { values, positionals } = parseArgs({ options: { json: { type: 'boolean' } }, allowPositionals: true });
const known = mapNames();
const unknown = positionals.filter((name) => !known.includes(name));
if (unknown.length) fail(`No such map: ${unknown.join(', ')}. Available: ${known.join(', ')}`);

const results = (positionals.length ? positionals : known).map((name) => {
  const { issues } = loadMap(name);
  return { map: name, ok: !issues.some((issue) => issue.severity === 'error'), issues };
});

if (values.json) {
  console.log(JSON.stringify(results, null, 2));
} else {
  for (const { map, ok, issues } of results) {
    console.log(`${ok ? 'ok  ' : 'FAIL'} maps/${map}`);
    for (const issue of issues) console.log(formatIssue(issue));
  }
}
process.exitCode = results.every((result) => result.ok) ? 0 : 1;
