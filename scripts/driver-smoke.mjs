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

const vertexWork =
  '  for (let i = 0; i < 64; i++) { c = sin(c * 1.01 + c.yzx); if (c.x > corner.y) { break; } }';
const vertexShader = (declared, body, result) => `"use typeshade";
${declared}
@vertex
export function vs(corner: location<0, vec2>): builtin<"position"> {
  let c = vec3(corner, 1.);
${body}
  return ${result};
}
`;
const HOST_PROJECT = 'declare function hostProject(p: vec3): vec4;';
const HOST_PAIR = 'declare function hostPair(a: f32, b: f32): vec4;';
const TEXTURES = Array.from({ length: 33 }, (_, i) => i);
const FILES = {
  'vertex-plain.shade.ts': vertexShader('', '', 'vec4(c, 1.)'),
  'vertex-loop.shade.ts': vertexShader('', vertexWork, 'vec4(c, 1.)'),
  'host-plain.shade.ts': vertexShader(HOST_PROJECT, '', 'hostProject(c)'),
  'host-loop.shade.ts': vertexShader(HOST_PROJECT, vertexWork, 'hostProject(c)'),
  'host-opposite-plain.shade.ts': vertexShader(HOST_PAIR, '', 'hostPair(c.x, -c.x)'),
  'host-opposite.shade.ts': vertexShader(HOST_PAIR, vertexWork, 'hostPair(c.x, -c.x)'),
  'host-remainder-plain.shade.ts': vertexShader(HOST_PAIR, '', 'hostPair(c.x, 1. - c.x)'),
  'host-remainder.shade.ts': vertexShader(HOST_PAIR, vertexWork, 'hostPair(c.x, 1. - c.x)'),
  'pair.shade.ts': `"use typeshade";
interface Varyings {
  position: builtin<"position">;
  uv: location<0, vec2>;
  id: location<1, u32>;
}
@vertex
export function vs(corner: location<0, vec2>, i: builtin<"instance_index">): Varyings {
  return { position: vec4(corner, 0., 1.), uv: sin(corner), id: i };
}
@fragment
export function fs(v: Varyings): vec4 {
  return vec4(cos(v.uv), f32(v.id), 1.);
}
`,
  'alone.shade.ts': `"use typeshade";
interface Varyings {
  position: builtin<"position">;
  plain: location<0, vec2>;
  centre: location<1, vec3, { interpolate: ["perspective", "center"] }>;
  sample: location<2, vec2, { interpolate: ["perspective", "centroid"] }>;
  still: location<3, f32, { interpolate: "flat" }>;
  id: location<4, u32>;
}
@vertex
export function vs(corner: location<0, vec2>, i: builtin<"instance_index">): Varyings {
  let c = vec3(corner, 1.);
  return {
    position: vec4(c, 1.), plain: sin(corner), centre: cos(c), sample: exp(corner), still: sqrt(c.x), id: i,
  };
}
`,
  'refused.shade.ts': `"use typeshade";
${TEXTURES.map((i) => `declare const t${i}: texture_2d<f32>;`).join('\n')}
@fragment
export function fs(p: builtin<"position">): vec4 {
  const at = vec2i(p.xy);
  return ${TEXTURES.map((i) => `textureLoad(t${i}, at, 0)`).join(' + ')};
}
`,
};
const CHROME = join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe');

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

const edge = join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe');

async function startEdgeAlone(profile) {
  const { browserArgs } = await compiled('edge.js');
  spawnSync(edge, browserArgs(profile, 'about:blank'), { timeout: 120_000 });
}

// TypeShade writes no shader that a browser cannot compile on purpose, so the page of the command
// gets one here: this shows the log that ANGLE gives on Windows.
async function logOfRefusedShader(folder) {
  const { browserArgs, LOCAL_STATE, NO_SIGN_IN_PROBE } = await compiled('edge.js');
  const { linkPage, readLinks } = await compiled('page.js');
  const profile = join(folder, 'profile');
  mkdirSync(profile, { recursive: true });
  writeFileSync(join(profile, LOCAL_STATE), NO_SIGN_IN_PROBE);
  const page = join(folder, 'link.html');
  const fragment =
    '#version 300 es\nprecision highp float;\nout vec4 c;\nvoid main() { c = vec4(1.); }\n';
  const vertex =
    '#version 300 es\n#line 1 1\nfloat f() { return inside; }\n#line 2 0\nvoid main() {\n  gl_Position = outside;\n}\n';
  writeFileSync(page, linkPage([{ vertex, fragment }]));
  const run = spawnSync(edge, browserArgs(profile, pathToFileURL(page).href), {
    encoding: 'utf8',
    timeout: 120_000,
  });
  return readLinks(run.stdout)[0];
}

// One run must print every number, so a failure is kept until the end.
const failures = [];
async function check(what, act) {
  try {
    await act();
    console.log(`PASSED ${what}`);
  } catch (e) {
    console.log(`FAILED ${what}:`, e);
    failures.push(what);
  }
}

const work = mkdtempSync(join(root, 'driver smoke 한글 '));
const pids = join(work, 'pids.json');
try {
  const temp = join(work, 'temp 임시');
  mkdirSync(temp);
  const env = { ...process.env, TEMP: temp, TMP: temp };
  writeFileSync(join(work, 'plain.shade.ts'), shader(''));
  writeFileSync(join(work, 'loop.shade.ts'), shader(loop));
  for (const [name, text] of Object.entries(FILES)) writeFileSync(join(work, name), text);
  // Each call of the command must leave the count of failed sign-ins as it was.
  const explain = (...given) => {
    const signIns = failedSignIns();
    const run = spawnSync(process.execPath, [cli, 'explain', '--driver', 'fxc', ...given], {
      cwd: work,
      env,
      encoding: 'utf8',
      timeout: 240_000,
    });
    if (run.error) throw run.error;
    console.log(run.stdout, run.stderr);
    assert.equal(run.status, 0);
    const after = failedSignIns();
    console.log(`failed sign-ins: ${signIns} before, ${after} after explain ${given.join(' ')}`);
    assert.equal(after, signIns, 'the command added a failed sign-in to Windows');
    return { out: run.stdout, launches: run.stderr.match(/: starting .*/g) ?? [] };
  };
  const json = (...given) => {
    const { out, launches } = explain('--format', 'json', ...given);
    const files = JSON.parse(out).files.map((f) => f.entries.map((e) => e.driver));
    for (const [i, drivers] of files.entries())
      for (const driver of drivers)
        console.log(`READ ${given.at(i - files.length)}: ${JSON.stringify(driver)}`);
    return { files, entries: files.map(([first]) => first), launches };
  };
  const checkNumbers = (row, profile) => {
    assert.match(row.renderer ?? '', /Direct3D11|D3D11/, JSON.stringify(row));
    assert.ok(row.linkMilliseconds >= 0, JSON.stringify(row));
    assert.match(row.compiler ?? '', /^d3dcompiler_47\.dll \d+\./, JSON.stringify(row));
    assert.ok(row.compiler.includes(`, ${profile}_`), JSON.stringify(row));
    assert.ok(row.instructionSlots > 0, JSON.stringify(row));
  };
  const two = ['plain.shade.ts', 'loop.shade.ts'];
  await check('two fragment entries, one launch', async () => {
    explain(...two);
    const { entries: rows, launches } = json(...two);
    assert.equal(rows.length, 2);
    assert.deepEqual(launches, [': starting Edge once for 2 programs']);
    if (rows.some((row) => row.instructionSlots === null)) await sayWhyNotCounted(temp);
    for (const row of rows) checkNumbers(row, 'ps');
    const [plain, looped] = rows;
    assert.ok(looped.instructionSlots > plain.instructionSlots, JSON.stringify(rows));
  });

  const names = Object.keys(FILES);
  const { files, entries, launches } = json(...names);
  const rowOf = (name) => entries[names.indexOf(name)];
  const slots = Object.fromEntries(names.map((n) => [n, rowOf(n).instructionSlots ?? null]));
  console.log('SLOTS', JSON.stringify(slots));
  await check(`one launch for ${names.length} files`, () =>
    assert.deepEqual(launches, [`: starting Edge once for ${names.length} programs`]),
  );
  for (const name of names.filter((n) => n !== 'refused.shade.ts'))
    await check(`the numbers of ${name}`, () => checkNumbers(rowOf(name), 'vs'));
  await check('a loop in a vertex entry has more slots', () =>
    assert.ok(slots['vertex-loop.shade.ts'] > slots['vertex-plain.shade.ts']),
  );
  await check('the work for the argument of a stand-in is counted', () => {
    assert.ok(slots['host-loop.shade.ts'] > slots['host-plain.shade.ts']);
    assert.deepEqual(rowOf('host-loop.shade.ts').standIns, [
      { name: 'hostProject', kind: 'function' },
    ]);
  });
  // FXC removed the loop of both under a plain sum of the arguments (change 0232, rule 17).
  for (const name of ['host-opposite', 'host-remainder'])
    await check(`the arguments of ${name} do not cancel`, () =>
      assert.ok(
        slots[`${name}.shade.ts`] > slots[`${name}-plain.shade.ts`],
        JSON.stringify([slots[`${name}.shade.ts`], slots[`${name}-plain.shade.ts`]]),
      ),
    );
  await check('a vertex and a fragment entry with varyings', () => {
    const [vs, fs] = files[names.indexOf('pair.shade.ts')];
    checkNumbers(vs, 'vs');
    checkNumbers(fs, 'ps');
    assert.equal(vs.linkedWith, 'the fragment entry "fs"');
    assert.equal(fs.linkedWith, 'the vertex entry "vs"');
  });
  await check('a vertex entry alone, with outputs of several interpolations', () => {
    const alone = rowOf('alone.shade.ts');
    assert.equal(alone.linkedWith, 'a fragment shader that reads each output');
    assert.ok(alone.instructionSlots > slots['vertex-plain.shade.ts'], JSON.stringify(alone));
  });
  await check('a refused link gives its log', () => {
    const refused = rowOf('refused.shade.ts');
    assert.match(refused.notReported, /^the (link was refused|fragment shader did not compile)/);
    assert.ok(refused.log.length > 0, JSON.stringify(refused));
  });
  await check('a refused vertex shader gives its log and its lines', async () => {
    const signIns = failedSignIns();
    const broken = await logOfRefusedShader(join(work, 'refused'));
    console.log('READ a vertex shader that does not compile:', JSON.stringify(broken));
    assert.equal(broken.compiled.vertex, false);
    assert.match(broken.logs.vertex, /1:1: 'inside'/);
    assert.match(broken.logs.vertex, /0:3: 'outside'/);
    assert.equal(failedSignIns(), signIns, 'the page added a failed sign-in to Windows');
  });
  if (existsSync(CHROME))
    await check('--browser with Chrome', () => {
      const chrome = json('--browser', CHROME, ...two);
      assert.equal(chrome.launches.length, 1, chrome.launches.join('\n'));
      for (const row of chrome.entries) {
        checkNumbers(row, 'ps');
        assert.match(row.browser, /Chrome \d+\.\d+\.\d+\.\d+$/);
      }
    });
  else console.log(`SKIPPED --browser with Chrome: no file at ${CHROME}`);
  await check('--browser with a program that is not a Chromium', () => {
    const [other] = json('--browser', process.execPath, 'plain.shade.ts').entries;
    assert.match(other.notReported, /may not be a Chromium/);
    assert.ok(other.notReported.includes('node.exe'), other.notReported);
  });

  const left = readdirSync(temp).filter((n) => n.startsWith('typeshade-driver-'));
  assert.deepEqual(left, [], 'the command left a temporary folder');

  const beforeEmptyProfile = failedSignIns();
  await startEdgeAlone(join(work, 'profile'));
  console.log(
    `failed sign-ins: ${beforeEmptyProfile} before, ` +
      `${failedSignIns()} after Edge with an empty profile`,
  );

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
  assert.deepEqual(failures, [], 'see each FAILED line above');
  console.log(
    'Driver smoke passed: the counts of both stages, a stand-in, the logs, --browser, and a ' +
      'process tree ended at the limit',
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
