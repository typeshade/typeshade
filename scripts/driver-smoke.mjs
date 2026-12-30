// Copy beside a fresh consumer's package.json on Windows, then run with Node. No repository imports.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const cliRoot = join(root, 'node_modules', '@typeshade', 'cli');
const cli = join(
  cliRoot,
  JSON.parse(readFileSync(join(cliRoot, 'package.json'), 'utf8')).bin.typeshade,
);

const shader = (body) => `"use typeshade";
@fragment
export function fs(p: builtin<"position">): vec4 {
  let c = vec3(p.x, p.y, 1.);
${body}
  return vec4(c, 1.);
}
`;
const loop =
  '  for (let i = 0; i < 64; i++) { c = sin(c * 1.01 + c.yzx); if (c.x > p.y) { break; } }';

const compiled = (file) =>
  import(
    pathToFileURL(join(root, 'node_modules', 'typeshade', 'dist', 'src', 'cli', 'explain', file))
      .href
  );

// The report gives no text of PowerShell, so a count that is missing is asked again with its error.
async function sayWhyNotCounted(temp) {
  const { SLOTS_SCRIPT } = await compiled('slots.js');
  const windows = process.env.SystemRoot;
  for (const parent of [temp, process.env.TEMP]) {
    const folder = mkdtempSync(join(parent, 'why-'));
    const hlsl = join(folder, 'fragment.hlsl');
    writeFileSync(hlsl, 'float4 main() : SV_Target { return 1; }');
    const env = {
      ...process.env,
      PSModulePath: undefined,
      TEMP: folder,
      TMP: folder,
      TYPESHADE_DLL: join(windows, 'System32', 'd3dcompiler_47.dll'),
      TYPESHADE_HLSL: hlsl,
      TYPESHADE_PROFILE: 'ps_5_0',
      TYPESHADE_FLAGS: '49152',
    };
    const shell = join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const args = ['-NoProfile', '-NonInteractive', '-Command', SLOTS_SCRIPT];
    const run = spawnSync(shell, args, { env, encoding: 'utf8', timeout: 120_000 });
    console.log(`the count with TEMP=${folder}: exit ${run.status}`, run.stdout, run.stderr);
    rmSync(folder, { recursive: true, force: true });
  }
}

// Chromium signs in to Windows once with a blank password for each new profile, and Windows counts
// each failure towards a lockout of the account (#3548).
function failedSignIns() {
  const shell = join(
    process.env.SystemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  const script = '([ADSI]"WinNT://$env:COMPUTERNAME/$env:USERNAME,user").BadPasswordAttempts.Value';
  const run = spawnSync(shell, ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, PSModulePath: undefined },
    encoding: 'utf8',
    timeout: 120_000,
  });
  const count = Number.parseInt(run.stdout, 10);
  assert.ok(Number.isInteger(count), `no count of failed sign-ins: ${run.stdout} ${run.stderr}`);
  return count;
}

async function startEdgeAlone(profile) {
  const { edgeArgs } = await compiled('edge.js');
  const edge = join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe');
  spawnSync(edge, edgeArgs(profile, 'about:blank'), { timeout: 120_000 });
}

const work = mkdtempSync(join(root, 'driver smoke 한글 '));
const pids = join(work, 'pids.json');
try {
  const temp = join(work, 'temp 임시');
  mkdirSync(temp);
  const env = { ...process.env, TEMP: temp, TMP: temp };
  writeFileSync(join(work, 'plain.shade.ts'), shader(''));
  writeFileSync(join(work, 'loop.shade.ts'), shader(loop));
  const explain = (...format) => {
    const args = [cli, 'explain', '--driver', 'fxc', ...format, 'plain.shade.ts', 'loop.shade.ts'];
    const run = spawnSync(process.execPath, args, {
      cwd: work,
      env,
      encoding: 'utf8',
      timeout: 240_000,
    });
    if (run.error) throw run.error;
    console.log(run.stdout, run.stderr);
    assert.equal(run.status, 0);
    return run.stdout;
  };
  const before = failedSignIns();
  explain();
  const after = failedSignIns();
  await startEdgeAlone(join(work, 'profile'));
  console.log(
    `failed sign-ins: ${before} before, ${after} after the command, ` +
      `${failedSignIns()} after Edge with an empty profile`,
  );
  assert.equal(after, before, 'the command added a failed sign-in to Windows');
  const rows = JSON.parse(explain('--format', 'json')).files.map((f) => f.entries[0].driver);
  assert.equal(rows.length, 2);
  if (rows.some((row) => row.instructionSlots === null)) await sayWhyNotCounted(temp);
  for (const row of rows) {
    assert.match(row.renderer ?? '', /Direct3D11|D3D11/, JSON.stringify(row));
    assert.ok(row.linkMilliseconds >= 0, JSON.stringify(row));
    assert.match(row.compiler ?? '', /^d3dcompiler_47\.dll \d+\./, JSON.stringify(row));
    assert.ok(row.instructionSlots > 0, JSON.stringify(row));
  }
  const [plain, looped] = rows;
  assert.ok(looped.instructionSlots > plain.instructionSlots, JSON.stringify(rows));
  const left = readdirSync(temp).filter((n) => n.startsWith('typeshade-driver-'));
  assert.deepEqual(left, [], 'the command left a temporary folder');

  const { runLimited } = await compiled('run-limited.js');
  const parent = `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });
    require('node:fs').writeFileSync(process.env.PIDS, JSON.stringify([process.pid, child.pid]));
    setInterval(() => {}, 1000);
  `;
  const ran = runLimited(spawnSync, process.execPath, process.env, {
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
  for (const pid of existsSync(pids) ? JSON.parse(readFileSync(pids, 'utf8')) : []) {
    try {
      process.kill(pid);
    } catch (e) {
      if (e.code !== 'ESRCH') throw e;
    }
  }
  rmSync(work, { recursive: true, force: true });
}
