// Copy beside a fresh consumer's package.json on Windows, then run with Node. No repository imports.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const cliRoot = join(root, 'node_modules', '@typeshade', 'cli');
const cli = join(
  cliRoot,
  JSON.parse(readFileSync(join(cliRoot, 'package.json'), 'utf8')).bin.typeshade,
);

const shader = (body) => `"use typeshade";
// </script> ends no script of the page
@fragment
export function fs(p: builtin<"position">): vec4 {
  let c = vec3(p.x, p.y, 1.);
${body}
  return vec4(c, 1.);
}
`;
const loop =
  '  for (let i = 0; i < 64; i++) { c = sin(c * 1.01 + c.yzx); if (c.x > p.y) { break; } }';

const profiles = () => readdirSync(tmpdir()).filter((n) => n.startsWith('typeshade-driver-'));
const before = profiles();

const work = mkdtempSync(join(root, 'driver smoke 한글 '));
try {
  writeFileSync(join(work, 'plain.shade.ts'), shader(''));
  writeFileSync(join(work, 'loop.shade.ts'), shader(loop));
  const explain = (...format) => {
    const args = [cli, 'explain', '--driver', 'fxc', ...format, 'plain.shade.ts', 'loop.shade.ts'];
    const run = spawnSync(process.execPath, args, { cwd: work, encoding: 'utf8' });
    if (run.error) throw run.error;
    console.log(run.stdout, run.stderr);
    assert.equal(run.status, 0);
    return run.stdout;
  };
  explain();
  const rows = JSON.parse(explain('--format', 'json')).files.map((f) => f.entries[0].driver);
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.match(row.renderer ?? '', /Direct3D11|D3D11/, JSON.stringify(row));
    assert.ok(row.linkMilliseconds >= 0, JSON.stringify(row));
    assert.match(row.compiler ?? '', /^d3dcompiler_47\.dll \d+\./, JSON.stringify(row));
    assert.ok(row.instructionSlots > 0, JSON.stringify(row));
  }
  const [plain, looped] = rows;
  assert.ok(looped.instructionSlots > plain.instructionSlots, JSON.stringify(rows));
  assert.deepEqual(profiles(), before, 'the command left a temporary folder');

  const watch = join(
    root,
    'node_modules',
    'typeshade',
    'dist',
    'src',
    'cli',
    'explain',
    'watch.js',
  );
  const { runWatched } = await import(pathToFileURL(watch).href);
  const pids = join(work, 'pids.json');
  const parent = `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });
    require('node:fs').writeFileSync(process.env.PIDS, JSON.stringify([process.pid, child.pid]));
    setInterval(() => {}, 1000);
  `;
  const ran = runWatched(spawnSync, process.execPath, process.env, {
    file: process.execPath,
    args: ['-e', parent],
    env: { PIDS: pids },
    limitMs: 5000,
  });
  assert.equal(ran.outcome, 'limit');
  for (const pid of JSON.parse(readFileSync(pids, 'utf8')))
    assert.throws(() => process.kill(pid, 0), `process ${pid} is still running`);
  console.log(
    'Driver smoke passed: two shaders, their counts, and a process tree ended at the limit',
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
