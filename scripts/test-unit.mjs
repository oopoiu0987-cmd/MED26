// Discover added regression files automatically, but never run Deno files with Node.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}
const candidates = [
  ...files('src/lib').filter((path) => path.endsWith('.test.ts')),
  ...files('supabase/functions').filter((path) => path.endsWith('.test.ts')),
  ...files('tests').filter((path) => /(?:\.test|regression)\.mjs$/.test(path)),
].sort();
const edge = candidates.filter((path) => /\bDeno\.test\s*\(/.test(readFileSync(path, 'utf8')));
const node = candidates.filter((path) => !edge.includes(path));
const edgeMode = process.argv.includes('--edge');
const selected = edgeMode ? edge : node;
console.log(`${edgeMode ? 'Deno Edge' : 'Node'} isolated regression files: ${selected.length}`);
if (!edgeMode && edge.length) console.log(`Separate Deno fixtures (${edge.length}): run npm run test:edge; not counted as Node coverage.`);
if (!selected.length) throw new Error('No regression files discovered');
const binary = edgeMode ? process.env.MED26_DENO_BIN || 'deno' : process.execPath;
const args = edgeMode
  ? ['test', '--cached-only', '--allow-env', ...selected]
  : ['--test', '--experimental-strip-types', '--import', './tests/no-network.mjs', ...selected];
// Edge receives no --allow-net: provider and Supabase requests must remain mocked.
const result = spawnSync(binary, args, { stdio: 'inherit' });
if (result.error) {
  console.error(edgeMode ? 'Deno is required for Edge fixtures. Set MED26_DENO_BIN to a local binary; dependencies must already be cached.' : result.error.message);
  process.exitCode = 1;
} else process.exitCode = result.status ?? 1;
